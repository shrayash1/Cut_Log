import Foundation

struct EstItem: Identifiable, Hashable {
    var id = UUID()
    var name = ""
    var portion = ""
    var protein = 0.0
    var kcal = 0.0
    var carbs = 0.0
    var fat = 0.0
    var fiber = 0.0

    init() {}
    init(_ o: [String: Any]) {
        name = (o["name"] as? String) ?? ""
        portion = (o["portion"] as? String) ?? ""
        protein = LLM.number(o["protein"]); kcal = LLM.number(o["kcal"])
        carbs = LLM.number(o["carbs"]); fat = LLM.number(o["fat"]); fiber = LLM.number(o["fiber"])
    }

    var title: String { portion.isEmpty ? name : "\(name), \(portion)" }
    var asDict: [String: Any] {
        ["name": title, "protein": protein, "kcal": kcal, "carbs": carbs, "fat": fat, "fiber": fiber]
    }
}

enum Prompts {
    static let nepali = "they usually eat home-cooked Nepali food (rice, dal, tarkari, achar, chicken curry, choila, soya chunks, eggs, roti)"

    static func estimate(mealType: String, note: String) -> String {
        let n = note.replacingOccurrences(of: "\"", with: "'")
        return "You are a careful nutrition estimator for someone on a fat-loss cut (high protein). Look at the attached meal photo (\(mealType.lowercased())) and estimate the nutrition of everything on the plate/in the bowl that will be eaten.\n\n"
        + (n.isEmpty ? "" : "The eater's note (trust it over what you see for amounts and ingredients): \"\(n)\"\n\n")
        + "Context: \(nepali). Use plate, bowl, spoon and hand size to judge portions.\n"
        + "Rules:\n- One entry per distinct food. Give a portion in common units (cups, pieces, grams).\n- Use USDA FoodData Central values for generic foods, the brand label if a package is visible.\n- Cooked values for cooked food. For home cooking assume modest oil unless the food looks oily; cooking oil is the most common miss, so include it inside the dish it's in and mention it in the portion.\n- Do not invent precision. If a portion is hard to judge (hidden under rice, deep bowl, sauce), give your best guess and set confidence to \"low\".\n- If something important is unclear (amount of rice, oil, what the meat is), ask ONE short question.\n- If the photo isn't food, return an empty items list and say so in question.\n\n"
        + "Reply with ONLY a JSON object, no prose:\n{\"items\":[{\"name\": string (short, e.g. \"White rice\"), \"portion\": string (e.g. \"1.5 cups cooked\"), \"protein\": number g, \"kcal\": number, \"carbs\": number g, \"fat\": number g, \"fiber\": number g}], \"confidence\":\"high\"|\"medium\"|\"low\", \"question\": string or \"\" }"
    }

    static func refine(mealType: String, note: String, chat: [(role: String, text: String)], shown: [EstItem], message: String) -> String {
        let n = note.replacingOccurrences(of: "\"", with: "'")
        let before = chat.map { ($0.role == "user" ? "Them: " : "You: ") + $0.text }.joined(separator: "\n")
        let shownJSON = (try? JSONSerialization.data(withJSONObject: shown.map { $0.asDict }))
            .flatMap { String(data: $0, encoding: .utf8) } ?? "[]"
        return "You are a careful nutrition estimator for someone on a fat-loss cut (high protein). The attached photo is their \(mealType.lowercased()). You already estimated it, and they are now giving you more detail in a chat so you can correct the estimate.\n\n"
        + "Context: \(nepali).\n\n"
        + (n.isEmpty ? "" : "Their first note about the meal: \"\(n)\"\n\n")
        + (before.isEmpty ? "" : "Chat so far:\n\(before)\n\n")
        + "Items now on their screen (they may have fixed numbers by hand; keep those unless the new message changes them):\n\(shownJSON)\n\n"
        + "Their new message: \"\(message.replacingOccurrences(of: "\"", with: "'"))\"\n\n"
        + "Rules:\n- Trust what they tell you over what the photo seems to show, for amounts and ingredients.\n- Change only what their message affects. You may add, remove, split or merge items. Return the full updated list, not only the changed items.\n"
        + "- Use USDA FoodData Central values for generic foods and the brand label for packaged ones. Cooked values for cooked food; include cooking oil inside the dish it's in.\n"
        + "- Do not invent precision. If they only ask a question, answer it and return the items unchanged.\n"
        + "- \"reply\" is one or two short plain sentences: what you changed and by roughly how much, or the answer to their question. Add one short follow-up question only if something that matters is still unclear.\n\n"
        + "Reply with ONLY a JSON object, no prose:\n{\"items\":[{\"name\": string (short food name with its amount, e.g. \"White rice, 2 cups cooked\"), \"protein\": number g, \"kcal\": number, \"carbs\": number g, \"fat\": number g, \"fiber\": number g}], \"confidence\":\"high\"|\"medium\"|\"low\", \"reply\": string}"
    }

    static func lookup(_ q: String) -> String {
        "You are a nutrition reference. Estimate the nutrition for exactly this food and amount, as eaten:\n\n\"\(q.replacingOccurrences(of: "\"", with: "'"))\"\n\n"
        + "Rules:\n- Use USDA FoodData Central values for generic foods, and the brand's published label for branded products if you know it.\n"
        + "- If no amount is given, assume one typical serving and say which.\n- Cooked foods: use cooked values. Homemade South Asian dishes (dal, curry, momo, choila, etc.): assume typical home cooking with modest oil and say so.\n"
        + "- Never invent precision you don't have; if unsure, give your best estimate and set confidence to \"low\".\n\n"
        + "Reply with ONLY a JSON object, no prose:\n{\"name\": string (short label incl. amount), \"protein\": number g, \"kcal\": number, \"carbs\": number g, \"fat\": number g, \"fiber\": number g, \"basis\": string (one short sentence: amount assumed and source, e.g. \"1 cup (158 g) cooked, USDA\"), \"confidence\": \"high\"|\"medium\"|\"low\"}"
    }

    @MainActor
    static func coach(_ store: Store) -> String {
        let t = Store.today(), cur = store.selected
        let g = store.config.targets

        func mealLines(_ s: String) -> String {
            let ms = store.day(s).meals
            if ms.isEmpty { return "(nothing logged)" }
            return ms.map { m in
                var l = "- \(m.name): \(fmtNum(m.protein)) g protein, \(fmtNum(m.kcal)) kcal"
                if m.carbs != nil || m.fat != nil || m.fiber != nil {
                    l += ", carbs \(fmtNum(m.carbs ?? 0)) g, fat \(fmtNum(m.fat ?? 0)) g, fiber \(fmtNum(m.fiber ?? 0)) g"
                }
                return l
            }.joined(separator: "\n")
        }

        var hist: [String] = []
        for i in 0..<30 {
            let s = Store.addDays(t, -i)
            guard let d = store.days[s] else { continue }
            let x = store.totals(d)
            var p = [s + (i == 0 ? " (today)" : "")]
            p.append(d.meals.isEmpty ? "no food logged"
                     : "protein \(fmtNum(x.protein)) g, \(fmtNum(x.kcal)) kcal, carbs \(fmtNum(x.carbs)) g, fat \(fmtNum(x.fat)) g, fiber \(fmtNum(x.fiber)) g")
            if let w = d.weight, w > 0 { p.append("weight \(w) kg") }
            if let w = d.waist, w > 0 { p.append("waist \(w) cm") }
            if let tr = d.training { p.append(tr == "gym" ? "gym day" : "rest day") }
            hist.append(p.joined(separator: "; "))
        }

        var blocks = [t, Store.addDays(t, -1)]
        if cur != t && cur != Store.addDays(t, -1) { blocks.append(cur) }
        let dayBlocks = blocks.map { "Food on \($0)\($0 == t ? " (today)" : ""):\n\(mealLines($0))" }.joined(separator: "\n\n")

        let df = DateFormatter()
        df.dateFormat = "EEEE h:mm a"
        let presets = store.config.presets.map { "\($0.name) (\(fmtNum($0.protein)) g protein, \(fmtNum($0.kcal)) kcal)" }.joined(separator: "; ")

        return "You are the coach built into Cut Log, one person's fat-loss tracker. They are cutting from \(store.config.startWeight) kg to \(store.config.goalWeight) kg, mostly eat home-cooked Nepali food (rice, dal, tarkari, chicken curry, eggs, roti) and train at a gym.\n\n"
        + "Rules:\n- Answer from the log below and use its numbers. Never invent entries; if the log doesn't show something, say so.\n"
        + "- Be direct and brief: under 120 words unless they ask for more. Plain text only, no Markdown, no headings; short lines or hyphen lists are fine.\n"
        + "- When you suggest food, give a portion and rough protein and kcal for it.\n"
        + "- Judge weight by the trend across several weigh-ins, not one day.\n"
        + "- You cannot change the log. To log food they use Snap a meal, Look up or Quick add in the app.\n"
        + "- You are not a doctor. For injuries, medication, or eating far below their calorie target, tell them to check with one.\n\n"
        + "Now: \(df.string(from: Date())), \(t).\n"
        + "Daily targets: protein \(fmtNum(g.protein)) g (minimum), \(fmtNum(g.kcal)) kcal (ceiling), fat \(fmtNum(g.fat)) g (ceiling), fiber \(fmtNum(g.fiber)) g (minimum).\n\n"
        + dayBlocks + "\n\nDay by day, newest first (days with nothing recorded are left out):\n"
        + (hist.isEmpty ? "(no days recorded yet)" : hist.joined(separator: "\n"))
        + "\n\nTheir quick-add foods: " + (presets.isEmpty ? "none" : presets) + "."
    }
}

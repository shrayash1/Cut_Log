import Foundation

// MARK: - Tolerant coding helpers (the artifact's DB may hold numbers as strings, ids as numbers, etc.)

struct AnyKey: CodingKey {
    var stringValue: String
    var intValue: Int?
    init?(stringValue: String) { self.stringValue = stringValue }
    init?(intValue: Int) { self.stringValue = String(intValue); self.intValue = intValue }
}

extension KeyedDecodingContainer where Key == AnyKey {
    func num(_ k: String) -> Double? {
        guard let key = AnyKey(stringValue: k) else { return nil }
        if let v = try? decode(Double.self, forKey: key) { return v }
        if let s = try? decode(String.self, forKey: key) { return Double(s) }
        return nil
    }
    func str(_ k: String) -> String? {
        guard let key = AnyKey(stringValue: k) else { return nil }
        if let s = try? decode(String.self, forKey: key) { return s }
        if let d = try? decode(Double.self, forKey: key) {
            return d == d.rounded() ? String(Int64(d)) : String(d)
        }
        return nil
    }
    func bool(_ k: String) -> Bool? {
        guard let key = AnyKey(stringValue: k) else { return nil }
        return try? decode(Bool.self, forKey: key)
    }
    func list<T: Decodable>(_ k: String, _ type: T.Type) -> [T] {
        guard let key = AnyKey(stringValue: k) else { return [] }
        return (try? decode([T].self, forKey: key)) ?? []
    }
}

extension KeyedEncodingContainer where Key == AnyKey {
    mutating func put<T: Encodable>(_ k: String, _ v: T?) throws {
        guard let v = v, let key = AnyKey(stringValue: k) else { return }
        try encode(v, forKey: key)
    }
}

// MARK: - Meal (also used for quick-add presets)

struct Meal: Codable, Identifiable, Hashable {
    var id: String = UUID().uuidString
    var name: String = ""
    var protein: Double = 0
    var kcal: Double = 0
    var carbs: Double?
    var fat: Double?
    var fiber: Double?
    var dinner: Bool?
    var fromDinner: String?

    init(id: String = UUID().uuidString, name: String = "", protein: Double = 0, kcal: Double = 0,
         carbs: Double? = nil, fat: Double? = nil, fiber: Double? = nil,
         dinner: Bool? = nil, fromDinner: String? = nil) {
        self.id = id; self.name = name; self.protein = protein; self.kcal = kcal
        self.carbs = carbs; self.fat = fat; self.fiber = fiber
        self.dinner = dinner; self.fromDinner = fromDinner
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: AnyKey.self)
        id = c.str("id") ?? UUID().uuidString
        name = c.str("name") ?? ""
        protein = c.num("protein") ?? 0
        kcal = c.num("kcal") ?? 0
        carbs = c.num("carbs"); fat = c.num("fat"); fiber = c.num("fiber")
        dinner = c.bool("dinner")
        fromDinner = c.str("fromDinner")
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: AnyKey.self)
        try c.put("id", id); try c.put("name", name)
        try c.put("protein", protein); try c.put("kcal", kcal)
        try c.put("carbs", carbs); try c.put("fat", fat); try c.put("fiber", fiber)
        try c.put("dinner", dinner); try c.put("fromDinner", fromDinner)
    }

    var isDinner: Bool {
        if dinner == true { return true }
        if dinner == false { return false }
        let t = name.trimmingCharacters(in: .whitespaces).lowercased()
        return t == "dinner" || t.hasPrefix("dinner:") || t.hasPrefix("dinner ") || t.hasPrefix("dinner-") || t.hasPrefix("dinner–")
    }
}

// MARK: - Day

struct Day: Codable, Hashable {
    var date: String = ""
    var meals: [Meal] = []
    var weight: Double?
    var waist: Double?
    var training: String?          // "gym" | "rest"
    var autoLunchFrom: [String] = []

    init(date: String = "") { self.date = date }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: AnyKey.self)
        date = c.str("date") ?? ""
        meals = c.list("meals", Meal.self)
        weight = c.num("weight"); waist = c.num("waist")
        training = c.str("training")
        autoLunchFrom = c.list("autoLunchFrom", String.self)
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: AnyKey.self)
        try c.put("date", date); try c.put("meals", meals)
        try c.put("weight", weight); try c.put("waist", waist)
        try c.put("training", training); try c.put("autoLunchFrom", autoLunchFrom)
    }
}

// MARK: - Config

struct Targets: Codable, Hashable {
    var protein: Double = 140   // minimum
    var kcal: Double = 1900     // ceiling
    var fat: Double = 60        // ceiling
    var fiber: Double = 30      // minimum

    init() {}
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: AnyKey.self)
        protein = c.num("protein") ?? 140
        kcal = c.num("kcal") ?? 1900
        fat = c.num("fat") ?? 60
        fiber = c.num("fiber") ?? 30
    }
    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: AnyKey.self)
        try c.put("protein", protein); try c.put("kcal", kcal)
        try c.put("fat", fat); try c.put("fiber", fiber)
    }
}

struct Config: Codable, Hashable {
    var targets = Targets()
    var startWeight: Double = 79.5
    var goalWeight: Double = 69
    var usual: [String] = ["eggs", "shake"]
    var presets: [Meal] = Config.defaultPresets

    static let defaultPresets: [Meal] = [
        Meal(id: "eggs", name: "2 whole eggs", protein: 12, kcal: 144, carbs: 1, fat: 10, fiber: 0),
        Meal(id: "shake", name: "Protein shake + chia", protein: 18, kcal: 200, carbs: 12, fat: 8, fiber: 5),
        Meal(id: "banana", name: "Banana", protein: 1, kcal: 105, carbs: 27, fat: 0, fiber: 3),
        Meal(id: "rice", name: "Rice, 1 cup cooked", protein: 4, kcal: 205, carbs: 45, fat: 0, fiber: 1),
    ]

    init() {}
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: AnyKey.self)
        if let key = AnyKey(stringValue: "targets"), let t = try? c.decode(Targets.self, forKey: key) { targets = t }
        startWeight = c.num("startWeight") ?? 79.5
        goalWeight = c.num("goalWeight") ?? 69
        usual = c.list("usual", String.self)
        let p = c.list("presets", Meal.self)
        presets = p.isEmpty ? Config.defaultPresets : p
    }
    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: AnyKey.self)
        try c.put("targets", targets); try c.put("startWeight", startWeight)
        try c.put("goalWeight", goalWeight); try c.put("usual", usual); try c.put("presets", presets)
    }
}

// MARK: - Backup file ({ "days": { "2026-11-13": {...} }, "config": {...} })

struct Backup: Codable {
    var days: [String: Day] = [:]
    var config: Config?

    init(days: [String: Day] = [:], config: Config? = nil) { self.days = days; self.config = config }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: AnyKey.self)
        if let key = AnyKey(stringValue: "days") {
            if let dict = try? c.decode([String: Day].self, forKey: key) {
                days = dict
            } else if let arr = try? c.decode([Day].self, forKey: key) {
                for d in arr where !d.date.isEmpty { days[d.date] = d }
            }
        }
        for (k, v) in days where v.date.isEmpty { var d = v; d.date = k; days[k] = d }
        if let key = AnyKey(stringValue: "config") { config = try? c.decode(Config.self, forKey: key) }
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: AnyKey.self)
        try c.put("days", days); try c.put("config", config)
    }
}

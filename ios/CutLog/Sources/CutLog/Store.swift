import Foundation
import SwiftUI

struct Totals {
    var protein = 0.0, kcal = 0.0, carbs = 0.0, fat = 0.0, fiber = 0.0
}

@MainActor
final class Store: ObservableObject {
    @Published var days: [String: Day] = [:]
    @Published var config = Config()
    @Published var selected: String = Store.today()
    @Published var tab: Int = 0

    static let autoLunchStart = "2026-11-02"

    private let fileURL: URL = {
        let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        return dir.appendingPathComponent("cutlog.json")
    }()

    init() {
        load()
        syncRecent()
    }

    // MARK: Dates

    static let fmt: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    static func today() -> String { fmt.string(from: Date()) }

    static func addDays(_ s: String, _ n: Int) -> String {
        guard let d = fmt.date(from: s),
              let r = Calendar.current.date(byAdding: .day, value: n, to: d) else { return s }
        return fmt.string(from: r)
    }

    static func pretty(_ s: String) -> String {
        guard let d = fmt.date(from: s) else { return s }
        let o = DateFormatter()
        o.dateFormat = "EEE d MMM"
        return o.string(from: d)
    }

    // MARK: Persistence

    func load() {
        guard let data = try? Data(contentsOf: fileURL),
              let b = try? JSONDecoder().decode(Backup.self, from: data) else { return }
        days = b.days
        if let c = b.config { config = c }
    }

    func save() {
        let b = Backup(days: days, config: config)
        if let data = try? JSONEncoder().encode(b) {
            try? data.write(to: fileURL, options: .atomic)
        }
    }

    func exportData() -> Data? {
        let enc = JSONEncoder()
        enc.outputFormatting = [.prettyPrinted, .sortedKeys]
        return try? enc.encode(Backup(days: days, config: config))
    }

    /// Merge a backup into the log. Imported days replace same-date days; config replaces config.
    @discardableResult
    func importData(_ data: Data) -> String {
        guard let b = try? JSONDecoder().decode(Backup.self, from: data) else {
            return "That isn't a Cut Log export."
        }
        guard !b.days.isEmpty || b.config != nil else { return "Nothing found in that file." }
        for (k, v) in b.days { days[k] = v }
        if let c = b.config { config = c }
        save()
        return "Imported \(b.days.count) day(s)\(b.config != nil ? " and your settings" : "")."
    }

    // MARK: Day access

    func day(_ s: String) -> Day { days[s] ?? Day(date: s) }

    func mutate(_ s: String, _ f: (inout Day) -> Void) {
        var d = day(s)
        d.date = s
        f(&d)
        days[s] = d
        save()
    }

    func totals(_ d: Day) -> Totals {
        var t = Totals()
        for m in d.meals {
            t.protein += m.protein; t.kcal += m.kcal
            t.carbs += m.carbs ?? 0; t.fat += m.fat ?? 0; t.fiber += m.fiber ?? 0
        }
        return t
    }

    func addMeal(_ m: Meal, to s: String) { mutate(s) { $0.meals.append(m) } }
    func deleteMeal(_ id: String, on s: String) { mutate(s) { $0.meals.removeAll { $0.id == id } } }
    func toggleDinner(_ id: String, on s: String) {
        mutate(s) { d in
            if let i = d.meals.firstIndex(where: { $0.id == id }) {
                d.meals[i].dinner = !d.meals[i].isDinner
            }
        }
    }

    func saveConfig() { save() }

    // MARK: Dinner -> next day's lunch (same rule as the web app)

    static func lunchName(_ n: String) -> String {
        var s = n.trimmingCharacters(in: .whitespaces)
        if s.lowercased().hasPrefix("dinner") {
            s = String(s.dropFirst(6)).trimmingCharacters(in: CharacterSet(charactersIn: " :-–"))
        }
        return "Lunch (leftovers): " + s
    }

    func syncLunch(_ s: String) {
        guard s >= Store.autoLunchStart, s <= Store.today() else { return }
        guard let prev = days[Store.addDays(s, -1)] else { return }
        let dinners = prev.meals.filter { $0.isDinner }
        if dinners.isEmpty { return }
        let d = day(s)
        let done = Set(d.autoLunchFrom)
        let add = dinners.filter { !done.contains($0.id) }
        if add.isEmpty { return }
        let copies: [Meal] = add.map {
            var c = $0
            c.id = UUID().uuidString
            c.name = Store.lunchName($0.name)
            c.dinner = false
            c.fromDinner = $0.id
            return c
        }
        mutate(s) { d in
            d.meals = copies + d.meals
            d.autoLunchFrom = d.autoLunchFrom + add.map { $0.id }
        }
    }

    func syncRecent() {
        syncLunch(Store.addDays(Store.today(), -1))
        syncLunch(Store.today())
    }

    // MARK: Helpers for stats and the coach

    func sortedDates() -> [String] { days.keys.sorted() }

    func weightSeries(last n: Int = 60) -> [(date: String, weight: Double)] {
        let cutoff = Store.addDays(Store.today(), -n)
        return sortedDates().compactMap { k in
            guard k >= cutoff, let w = days[k]?.weight, w > 0 else { return nil }
            return (k, w)
        }
    }

    func mealGuess(_ date: Date = Date()) -> String {
        let c = Calendar.current.dateComponents([.hour, .minute], from: date)
        let h = Double(c.hour ?? 12) + Double(c.minute ?? 0) / 60
        if h < 10.5 { return "Breakfast" }
        if h < 15.5 { return "Lunch" }
        if h >= 17 && h < 23.5 { return "Dinner" }
        return "Snack"
    }
}

func fmtNum(_ v: Double, _ digits: Int = 0) -> String {
    String(format: "%.\(digits)f", v)
}

import SwiftUI
import Charts

struct TrendsView: View {
    @EnvironmentObject var store: Store

    private struct Pt: Identifiable { let id = UUID(); let date: Date; let w: Double; let avg: Double }

    private var points: [Pt] {
        let s = store.weightSeries(last: 60)
        return s.enumerated().compactMap { i, e in
            guard let d = Store.fmt.date(from: e.date) else { return nil }
            let win = s[max(0, i - 6)...i].map { $0.weight }
            return Pt(date: d, w: e.weight, avg: win.reduce(0, +) / Double(win.count))
        }
    }

    var body: some View {
        let all = store.weightSeries(last: 3650)
        let latest = all.last?.weight
        let lost = latest.map { store.config.startWeight - $0 }
        let toGoal = latest.map { $0 - store.config.goalWeight }
        let last7 = (0..<7).map { store.day(Store.addDays(Store.today(), -$0)) }
        let proteinAvg = last7.filter { !$0.meals.isEmpty }.map { store.totals($0).protein }
        let gym = last7.filter { $0.training == "gym" }.count
        let waist = store.sortedDates().reversed().compactMap { store.days[$0]?.waist }.first

        List {
            Section("Stats") {
                stat("Latest weight", latest.map { fmtNum($0, 1) + " kg" } ?? "–")
                stat("Lost so far", lost.map { fmtNum($0, 1) + " kg" } ?? "–")
                stat("To goal", toGoal.map { fmtNum(max($0, 0), 1) + " kg" } ?? "–")
                stat("7-day protein avg", proteinAvg.isEmpty ? "–" : fmtNum(proteinAvg.reduce(0, +) / Double(proteinAvg.count)) + " g")
                stat("Gym days (last 7)", "\(gym)")
                stat("Latest waist", waist.map { fmtNum($0, 1) + " cm" } ?? "–")
            }

            Section("Weight, last 60 days") {
                if points.count < 2 {
                    Text("Log a few weigh-ins to see the trend.").foregroundStyle(.secondary)
                } else {
                    Chart {
                        ForEach(points) { p in
                            PointMark(x: .value("Date", p.date), y: .value("kg", p.w)).foregroundStyle(.gray)
                            LineMark(x: .value("Date", p.date), y: .value("kg", p.avg)).foregroundStyle(.green)
                        }
                    }
                    .chartYScale(domain: .automatic(includesZero: false))
                    .frame(height: 220)
                    Text("Dots are weigh-ins, the line is the 7-day average.").font(.caption).foregroundStyle(.secondary)
                }
            }

            Section("Last 14 days") {
                ForEach(0..<14, id: \.self) { i in
                    let s = Store.addDays(Store.today(), -i)
                    let d = store.day(s)
                    let t = store.totals(d)
                    Button {
                        store.selected = s; store.tab = 0
                    } label: {
                        HStack {
                            Text(Store.pretty(s)).foregroundStyle(.primary)
                            Spacer()
                            Text(d.meals.isEmpty ? "–" : "\(fmtNum(t.protein)) g · \(fmtNum(t.kcal)) kcal").font(.caption).foregroundStyle(.secondary)
                            Text(d.weight.map { fmtNum($0, 1) } ?? "").font(.caption.monospacedDigit()).frame(width: 44, alignment: .trailing)
                        }
                    }
                }
            }
        }
        .navigationTitle("Progress")
    }

    private func stat(_ a: String, _ b: String) -> some View {
        HStack { Text(a); Spacer(); Text(b).monospacedDigit().foregroundStyle(.secondary) }
    }
}

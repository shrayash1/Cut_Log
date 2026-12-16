import SwiftUI

struct Meter: View {
    var title: String
    var value: Double
    var target: Double
    var unit: String
    var ceiling: Bool

    var body: some View {
        let over = value > target
        let bad = ceiling ? over : false
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Text(title).font(.subheadline.weight(.semibold))
                Spacer()
                Text("\(fmtNum(value)) / \(fmtNum(target)) \(unit)")
                    .font(.subheadline.monospacedDigit())
                    .foregroundStyle(bad ? .red : .primary)
            }
            ProgressView(value: min(value, target), total: max(target, 1))
                .tint(bad ? .red : (ceiling ? .orange : .green))
            Text(ceiling
                 ? (over ? "\(fmtNum(value - target)) \(unit) over" : "\(fmtNum(target - value)) \(unit) left")
                 : (value >= target ? "target hit" : "\(fmtNum(target - value)) \(unit) to go"))
                .font(.caption).foregroundStyle(.secondary)
        }
    }
}

struct TodayView: View {
    @EnvironmentObject var store: Store
    @State private var showSnap = false
    @State private var showLookup = false
    @State private var showAdd = false
    @State private var weightText = ""
    @State private var waistText = ""

    var body: some View {
        let d = store.day(store.selected)
        let t = store.totals(d)
        let g = store.config.targets

        List {
            Section {
                HStack {
                    Button { store.selected = Store.addDays(store.selected, -1) } label: { Image(systemName: "chevron.left") }
                    Spacer()
                    VStack {
                        Text(Store.pretty(store.selected)).font(.headline)
                        if store.selected != Store.today() {
                            Button("Today") { store.selected = Store.today() }.font(.caption)
                        }
                    }
                    Spacer()
                    Button { store.selected = Store.addDays(store.selected, 1) } label: { Image(systemName: "chevron.right") }
                }
                .buttonStyle(.borderless)
            }

            Section("Day") {
                Meter(title: "Protein", value: t.protein, target: g.protein, unit: "g", ceiling: false)
                Meter(title: "Calories", value: t.kcal, target: g.kcal, unit: "kcal", ceiling: true)
                Meter(title: "Fat", value: t.fat, target: g.fat, unit: "g", ceiling: true)
                Meter(title: "Fiber", value: t.fiber, target: g.fiber, unit: "g", ceiling: false)
                HStack { Text("Carbs"); Spacer(); Text("\(fmtNum(t.carbs)) g").monospacedDigit() }
            }

            Section {
                Button { showSnap = true } label: { Label("Snap a meal", systemImage: "camera") }
                Button { showLookup = true } label: { Label("Look up a food", systemImage: "magnifyingglass") }
                Button { showAdd = true } label: { Label("Add something else", systemImage: "plus.circle") }
            }

            let chips = store.config.usual.compactMap { id in store.config.presets.first { $0.id == id } }
            if !chips.isEmpty {
                Section("Quick add") {
                    ForEach(chips) { p in
                        Button {
                            var m = p; m.id = UUID().uuidString
                            store.addMeal(m, to: store.selected)
                        } label: {
                            HStack {
                                Text(p.name)
                                Spacer()
                                Text("\(fmtNum(p.protein)) g · \(fmtNum(p.kcal)) kcal").font(.caption).foregroundStyle(.secondary)
                            }
                        }
                    }
                }
            }

            Section("Eaten") {
                if d.meals.isEmpty { Text("Nothing logged yet.").foregroundStyle(.secondary) }
                ForEach(d.meals) { m in
                    VStack(alignment: .leading, spacing: 2) {
                        Text(m.name)
                        Text("\(fmtNum(m.protein)) g protein · \(fmtNum(m.kcal)) kcal"
                             + (m.carbs != nil ? " · \(fmtNum(m.carbs ?? 0))c \(fmtNum(m.fat ?? 0))f \(fmtNum(m.fiber ?? 0))fb" : ""))
                            .font(.caption).foregroundStyle(.secondary)
                    }
                    .swipeActions(edge: .trailing) {
                        Button(role: .destructive) { store.deleteMeal(m.id, on: store.selected) } label: { Label("Delete", systemImage: "trash") }
                        Button { store.toggleDinner(m.id, on: store.selected) } label: {
                            Label(m.isDinner ? "Not dinner" : "Dinner", systemImage: "moon")
                        }.tint(.indigo)
                    }
                    .overlay(alignment: .topTrailing) {
                        if m.isDinner { Image(systemName: "moon.fill").font(.caption).foregroundStyle(.indigo) }
                    }
                }
            }

            Section("Body") {
                HStack { Text("Weight (kg)"); Spacer(); TextField("0", text: $weightText).keyboardType(.decimalPad).multilineTextAlignment(.trailing).frame(width: 90) }
                HStack { Text("Waist (cm)"); Spacer(); TextField("0", text: $waistText).keyboardType(.decimalPad).multilineTextAlignment(.trailing).frame(width: 90) }
                Picker("Training", selection: Binding(
                    get: { d.training ?? "" },
                    set: { v in store.mutate(store.selected) { $0.training = v.isEmpty ? nil : v } }
                )) {
                    Text("–").tag("")
                    Text("Gym").tag("gym")
                    Text("Rest").tag("rest")
                }.pickerStyle(.segmented)
                Button("Save body") { saveBody() }
            }
        }
        .navigationTitle("Cut Log")
        .onAppear { loadBody() }
        .onChange(of: store.selected) { loadBody() }
        .sheet(isPresented: $showSnap) { NavigationStack { SnapView() } }
        .sheet(isPresented: $showLookup) { NavigationStack { LookupView() } }
        .sheet(isPresented: $showAdd) { NavigationStack { AddMealView() } }
    }

    private func loadBody() {
        let d = store.day(store.selected)
        weightText = d.weight.map { fmtNum($0, 2) } ?? ""
        waistText = d.waist.map { fmtNum($0, 1) } ?? ""
    }

    private func saveBody() {
        let w = Double(weightText.replacingOccurrences(of: ",", with: "."))
        let c = Double(waistText.replacingOccurrences(of: ",", with: "."))
        store.mutate(store.selected) { $0.weight = (w ?? 0) > 0 ? w : nil; $0.waist = (c ?? 0) > 0 ? c : nil }
    }
}

struct AddMealView: View {
    @EnvironmentObject var store: Store
    @Environment(\.dismiss) var dismiss
    @State private var name = ""
    @State private var protein = 0.0
    @State private var kcal = 0.0
    @State private var carbs = 0.0
    @State private var fat = 0.0
    @State private var fiber = 0.0
    @State private var dinner = false
    @State private var saveAsQuick = false

    var body: some View {
        Form {
            TextField("Food and amount", text: $name)
            MacroFields(protein: $protein, kcal: $kcal, carbs: $carbs, fat: $fat, fiber: $fiber)
            Toggle("Dinner (copies to tomorrow's lunch)", isOn: $dinner)
            Toggle("Also save as quick-add", isOn: $saveAsQuick)
        }
        .navigationTitle("Add food")
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
            ToolbarItem(placement: .confirmationAction) {
                Button("Add") {
                    let m = Meal(name: name.isEmpty ? "Food" : name, protein: protein, kcal: kcal, carbs: carbs, fat: fat, fiber: fiber, dinner: dinner ? true : nil)
                    store.addMeal(m, to: store.selected)
                    if saveAsQuick {
                        var p = m; p.id = "p" + String(Int(Date().timeIntervalSince1970)); p.dinner = nil
                        store.config.presets.append(p); store.config.usual.append(p.id); store.saveConfig()
                    }
                    dismiss()
                }.disabled(kcal <= 0 && protein <= 0)
            }
        }
    }
}

struct MacroFields: View {
    @Binding var protein: Double
    @Binding var kcal: Double
    @Binding var carbs: Double
    @Binding var fat: Double
    @Binding var fiber: Double

    var body: some View {
        Group {
            row("Protein (g)", $protein)
            row("Calories", $kcal)
            row("Carbs (g)", $carbs)
            row("Fat (g)", $fat)
            row("Fiber (g)", $fiber)
        }
    }

    private func row(_ label: String, _ v: Binding<Double>) -> some View {
        HStack {
            Text(label)
            Spacer()
            TextField("0", value: v, format: .number).keyboardType(.decimalPad).multilineTextAlignment(.trailing).frame(width: 90)
        }
    }
}

import SwiftUI
import UniformTypeIdentifiers

struct SettingsView: View {
    @EnvironmentObject var store: Store
    @EnvironmentObject var ai: AISettings
    @State private var keyText = ""
    @State private var testResult = ""
    @State private var testing = false
    @State private var importing = false
    @State private var importMsg = ""
    @State private var pasteText = ""
    @State private var exportURL: URL?

    var body: some View {
        Form {
            Section {
                Picker("AI for chat, photos, lookup", selection: $ai.provider) {
                    ForEach(Provider.allCases) { Text($0.label).tag($0) }
                }
                SecureField("API key", text: $keyText)
                    .textInputAutocapitalization(.never).autocorrectionDisabled()
                    .onChange(of: keyText) { ai.setKey(keyText, ai.provider) }
                TextField("Model", text: Binding(
                    get: { ai.models[ai.provider.rawValue] ?? "" },
                    set: { ai.models[ai.provider.rawValue] = $0 }
                ), prompt: Text(ai.provider.defaultModel.isEmpty ? "model name" : ai.provider.defaultModel))
                    .textInputAutocapitalization(.never).autocorrectionDisabled()
                if ai.provider == .openai || ai.provider == .custom {
                    TextField("Base URL", text: Binding(
                        get: { ai.baseURLs[ai.provider.rawValue] ?? "" },
                        set: { ai.baseURLs[ai.provider.rawValue] = $0 }
                    ), prompt: Text(ai.provider.defaultBaseURL))
                        .textInputAutocapitalization(.never).autocorrectionDisabled().keyboardType(.URL)
                }
                Button(testing ? "Testing…" : "Test connection") { test() }.disabled(testing)
                if !testResult.isEmpty { Text(testResult).font(.callout) }
            } header: { Text("AI") } footer: {
                Text("\(ai.provider.keyHelp). Your key stays in this phone's Keychain and goes only to that provider. Photo estimates need a model that accepts images (e.g. gpt-4o, gemini-2.5-flash, any Claude).")
            }

            Section("Daily targets") {
                numRow("Protein (g, minimum)", $store.config.targets.protein)
                numRow("Calories (ceiling)", $store.config.targets.kcal)
                numRow("Fat (g, ceiling)", $store.config.targets.fat)
                numRow("Fiber (g, minimum)", $store.config.targets.fiber)
                numRow("Start weight (kg)", $store.config.startWeight)
                numRow("Goal weight (kg)", $store.config.goalWeight)
            }

            Section("Quick-add foods") {
                ForEach($store.config.presets) { $p in
                    VStack(alignment: .leading) {
                        HStack {
                            TextField("Name", text: $p.name)
                            Toggle("", isOn: Binding(
                                get: { store.config.usual.contains(p.id) },
                                set: { on in
                                    store.config.usual.removeAll { $0 == p.id }
                                    if on { store.config.usual.append(p.id) }
                                }
                            )).labelsHidden()
                        }
                        HStack {
                            small("P", $p.protein); small("kcal", $p.kcal)
                            small("C", optional: $p.carbs); small("F", optional: $p.fat); small("Fb", optional: $p.fiber)
                        }
                    }
                }
                .onDelete { store.config.presets.remove(atOffsets: $0) }
                Button("+ New quick-add") {
                    let p = Meal(id: "p" + String(Int(Date().timeIntervalSince1970)), name: "New food", protein: 0, kcal: 0)
                    store.config.presets.append(p); store.config.usual.append(p.id)
                }
            }

            Section {
                Button("Import from a file…") { importing = true }
                TextField("…or paste exported JSON here", text: $pasteText, axis: .vertical).lineLimit(1...3)
                if !pasteText.isEmpty {
                    Button("Import pasted JSON") { importMsg = store.importData(Data(pasteText.utf8)); pasteText = "" }
                }
                if let u = exportURL { ShareLink("Export my log", item: u) }
                if !importMsg.isEmpty { Text(importMsg).font(.callout) }
            } header: { Text("Your data") } footer: {
                Text("Everything is stored on this phone. Import merges days from a Cut Log export (days replace same-date days).")
            }
        }
        .navigationTitle("Settings")
        .onAppear { keyText = ai.key(ai.provider); makeExport() }
        .onChange(of: ai.provider) { keyText = ai.key(ai.provider); testResult = "" }
        .onChange(of: store.days) { makeExport() }
        .onChange(of: store.config) { store.saveConfig() }
        .fileImporter(isPresented: $importing, allowedContentTypes: [.json, .plainText]) { res in
            guard case .success(let url) = res else { return }
            let ok = url.startAccessingSecurityScopedResource()
            defer { if ok { url.stopAccessingSecurityScopedResource() } }
            if let d = try? Data(contentsOf: url) { importMsg = store.importData(d) } else { importMsg = "Couldn't read that file." }
        }
    }

    private func numRow(_ label: String, _ v: Binding<Double>) -> some View {
        HStack {
            Text(label)
            Spacer()
            TextField("0", value: v, format: .number).keyboardType(.decimalPad).multilineTextAlignment(.trailing).frame(width: 90)
        }
    }

    private func small(_ label: String, _ b: Binding<Double>) -> some View {
        VStack(spacing: 0) {
            Text(label).font(.caption2).foregroundStyle(.secondary)
            TextField("0", value: b, format: .number).keyboardType(.decimalPad).multilineTextAlignment(.center).textFieldStyle(.roundedBorder)
        }
    }

    private func small(_ label: String, optional b: Binding<Double?>) -> some View {
        small(label, Binding(get: { b.wrappedValue ?? 0 }, set: { b.wrappedValue = $0 }))
    }

    private func makeExport() {
        guard let data = store.exportData() else { return }
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("cutlog-export.json")
        try? data.write(to: url, options: .atomic)
        exportURL = url
    }

    private func test() {
        testing = true; testResult = ""
        let cfg = ai.current()
        Task {
            do {
                let r = try await LLM.complete(cfg, system: nil, messages: [LLMMessage(role: .user, text: "Reply with the single word: ok")], maxTokens: 2000)
                testResult = "Connected. Reply: " + r.prefix(60)
            } catch { testResult = error.localizedDescription }
            testing = false
        }
    }
}

import SwiftUI
import PhotosUI
import UIKit

struct CameraPicker: UIViewControllerRepresentable {
    var onImage: (UIImage) -> Void
    @Environment(\.dismiss) var dismiss

    func makeUIViewController(context: Context) -> UIImagePickerController {
        let p = UIImagePickerController()
        p.sourceType = UIImagePickerController.isSourceTypeAvailable(.camera) ? .camera : .photoLibrary
        p.delegate = context.coordinator
        return p
    }
    func updateUIViewController(_ vc: UIImagePickerController, context: Context) {}
    func makeCoordinator() -> Coordinator { Coordinator(self) }

    final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        let parent: CameraPicker
        init(_ p: CameraPicker) { parent = p }
        func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            if let img = info[.originalImage] as? UIImage { parent.onImage(img) }
            parent.dismiss()
        }
        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) { parent.dismiss() }
    }
}

func shrink(_ img: UIImage, maxSide: CGFloat = 1280) -> Data? {
    let s = max(img.size.width, img.size.height)
    let k = s > maxSide ? maxSide / s : 1
    let size = CGSize(width: img.size.width * k, height: img.size.height * k)
    let fmt = UIGraphicsImageRendererFormat.default()
    fmt.scale = 1
    let out = UIGraphicsImageRenderer(size: size, format: fmt).image { _ in img.draw(in: CGRect(origin: .zero, size: size)) }
    return out.jpegData(compressionQuality: 0.82)
}

struct SnapView: View {
    @EnvironmentObject var store: Store
    @EnvironmentObject var ai: AISettings
    @Environment(\.dismiss) var dismiss

    @State private var mealType = "Lunch"
    @State private var jpeg: Data?
    @State private var picked: PhotosPickerItem?
    @State private var showCamera = false
    @State private var note = ""
    @State private var items: [EstItem] = []
    @State private var confidence = ""
    @State private var chat: [(role: String, text: String)] = []
    @State private var chatText = ""
    @State private var busy = false
    @State private var error = ""
    @State private var task: Task<Void, Never>?

    var body: some View {
        Form {
            Section {
                Picker("Meal", selection: $mealType) {
                    ForEach(["Breakfast", "Lunch", "Dinner", "Snack"], id: \.self) { Text($0) }
                }.pickerStyle(.segmented)
                if let j = jpeg, let ui = UIImage(data: j) {
                    Image(uiImage: ui).resizable().scaledToFit().frame(maxHeight: 220).clipShape(RoundedRectangle(cornerRadius: 10))
                }
                HStack {
                    Button { showCamera = true } label: { Label("Camera", systemImage: "camera") }
                    Spacer()
                    PhotosPicker(selection: $picked, matching: .images) { Label("Gallery", systemImage: "photo") }
                }.buttonStyle(.borderless)
                TextField("Note (optional): what's in it, how much", text: $note, axis: .vertical)
                Button(busy ? "Looking…" : "Estimate") { estimate() }.disabled(jpeg == nil || busy)
            }

            if !error.isEmpty { Section { Text(error).foregroundStyle(.red).font(.callout) } }

            if !items.isEmpty {
                Section("Items\(confidence.isEmpty ? "" : " · confidence: \(confidence)")") {
                    ForEach($items) { $it in
                        VStack(alignment: .leading) {
                            TextField("Name", text: $it.name)
                            HStack {
                                num("P", $it.protein); num("kcal", $it.kcal); num("C", $it.carbs); num("F", $it.fat); num("Fb", $it.fiber)
                            }
                        }
                    }
                    .onDelete { items.remove(atOffsets: $0) }
                    Button("+ Item") { items.append(EstItem()) }
                    let p = items.reduce(0) { $0 + $1.protein }, k = items.reduce(0) { $0 + $1.kcal }
                    Text("Total: \(fmtNum(p)) g protein · \(fmtNum(k)) kcal").font(.subheadline.weight(.semibold))
                    Button("Add to log") { addToLog() }
                }

                Section("Tell the AI more (it re-checks the photo)") {
                    ForEach(Array(chat.enumerated()), id: \.offset) { _, m in
                        Text(m.text)
                            .padding(8)
                            .frame(maxWidth: .infinity, alignment: m.role == "user" ? .trailing : .leading)
                            .background(m.role == "user" ? Color.accentColor.opacity(0.15) : Color.gray.opacity(0.15))
                            .clipShape(RoundedRectangle(cornerRadius: 8))
                    }
                    TextField("e.g. rice was 2 cups, cooked in 1 tbsp oil", text: $chatText, axis: .vertical)
                    Button("Send") { refine() }.disabled(chatText.trimmingCharacters(in: .whitespaces).isEmpty || busy)
                }
            }
        }
        .navigationTitle("Snap a meal")
        .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close") { task?.cancel(); dismiss() } } }
        .onAppear { mealType = store.mealGuess() }
        .sheet(isPresented: $showCamera) { CameraPicker { setImage($0) } }
        .onChange(of: picked) {
            Task {
                if let data = try? await picked?.loadTransferable(type: Data.self), let ui = UIImage(data: data) { setImage(ui) }
            }
        }
    }

    private func num(_ label: String, _ b: Binding<Double>) -> some View {
        VStack(spacing: 0) {
            Text(label).font(.caption2).foregroundStyle(.secondary)
            TextField("0", value: b, format: .number).keyboardType(.decimalPad).multilineTextAlignment(.center).textFieldStyle(.roundedBorder)
        }
    }

    private func setImage(_ ui: UIImage) {
        jpeg = shrink(ui); items = []; chat = []; error = ""; confidence = ""
    }

    private func estimate() {
        guard let j = jpeg else { return }
        busy = true; error = ""; chat = []
        let cfg = ai.current()
        let prompt = Prompts.estimate(mealType: mealType, note: note)
        task = Task {
            do {
                let text = try await LLM.complete(cfg, system: nil, messages: [LLMMessage(role: .user, text: prompt, jpeg: j)])
                guard let o = LLM.jsonObject(from: text) else { throw LLMError.bad("Couldn't read the AI's answer. Try again.") }
                items = (o["items"] as? [[String: Any]] ?? []).map { EstItem($0) }
                confidence = (o["confidence"] as? String) ?? ""
                if let q = o["question"] as? String, !q.isEmpty { chat.append((role: "assistant", text: q)) }
                if items.isEmpty && chat.isEmpty { error = "No food found in that photo." }
            } catch { if !Task.isCancelled { self.error = error.localizedDescription } }
            busy = false
        }
    }

    private func refine() {
        guard let j = jpeg else { return }
        let msg = chatText.trimmingCharacters(in: .whitespaces)
        let before = chat
        chat.append((role: "user", text: msg)); chatText = ""
        busy = true; error = ""
        let cfg = ai.current()
        let prompt = Prompts.refine(mealType: mealType, note: note, chat: before, shown: items, message: msg)
        task = Task {
            do {
                let text = try await LLM.complete(cfg, system: nil, messages: [LLMMessage(role: .user, text: prompt, jpeg: j)])
                guard let o = LLM.jsonObject(from: text) else { throw LLMError.bad("Couldn't read the AI's answer. Try again.") }
                let new = (o["items"] as? [[String: Any]] ?? []).map { EstItem($0) }
                if !new.isEmpty { items = new }
                confidence = (o["confidence"] as? String) ?? confidence
                chat.append((role: "assistant", text: (o["reply"] as? String) ?? "Updated."))
            } catch { if !Task.isCancelled { self.error = error.localizedDescription } }
            busy = false
        }
    }

    private func addToLog() {
        for it in items where !it.name.trimmingCharacters(in: .whitespaces).isEmpty {
            let m = Meal(name: "\(mealType): \(it.title)", protein: it.protein, kcal: it.kcal, carbs: it.carbs, fat: it.fat, fiber: it.fiber,
                         dinner: mealType == "Dinner" ? true : nil)
            store.addMeal(m, to: store.selected)
        }
        dismiss()
    }
}

struct LookupView: View {
    @EnvironmentObject var store: Store
    @EnvironmentObject var ai: AISettings
    @Environment(\.dismiss) var dismiss
    @State private var query = ""
    @State private var busy = false
    @State private var error = ""
    @State private var name = ""
    @State private var basis = ""
    @State private var protein = 0.0
    @State private var kcal = 0.0
    @State private var carbs = 0.0
    @State private var fat = 0.0
    @State private var fiber = 0.0
    @State private var have = false
    @State private var quick = false

    var body: some View {
        Form {
            Section {
                TextField("e.g. 1 cup cooked dal, 2 momo", text: $query, axis: .vertical)
                Button(busy ? "Looking up…" : "Look up") { go() }.disabled(query.trimmingCharacters(in: .whitespaces).isEmpty || busy)
            }
            if !error.isEmpty { Section { Text(error).foregroundStyle(.red).font(.callout) } }
            if have {
                Section(basis) {
                    TextField("Name", text: $name)
                    MacroFields(protein: $protein, kcal: $kcal, carbs: $carbs, fat: $fat, fiber: $fiber)
                    Toggle("Also save as quick-add", isOn: $quick)
                    Button("Add to log") {
                        let m = Meal(name: name, protein: protein, kcal: kcal, carbs: carbs, fat: fat, fiber: fiber)
                        store.addMeal(m, to: store.selected)
                        if quick {
                            var p = m; p.id = "p" + String(Int(Date().timeIntervalSince1970))
                            store.config.presets.append(p); store.config.usual.append(p.id); store.saveConfig()
                        }
                        dismiss()
                    }
                }
            }
        }
        .navigationTitle("Look up a food")
        .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } } }
    }

    private func go() {
        busy = true; error = ""; have = false
        let cfg = ai.current(), prompt = Prompts.lookup(query)
        Task {
            do {
                let text = try await LLM.complete(cfg, system: nil, messages: [LLMMessage(role: .user, text: prompt)])
                guard let o = LLM.jsonObject(from: text) else { throw LLMError.bad("Couldn't read the AI's answer. Try again.") }
                name = (o["name"] as? String) ?? query
                basis = ((o["basis"] as? String) ?? "") + ((o["confidence"] as? String).map { " (\($0) confidence)" } ?? "")
                protein = LLM.number(o["protein"]); kcal = LLM.number(o["kcal"])
                carbs = LLM.number(o["carbs"]); fat = LLM.number(o["fat"]); fiber = LLM.number(o["fiber"])
                have = true
            } catch { self.error = error.localizedDescription }
            busy = false
        }
    }
}

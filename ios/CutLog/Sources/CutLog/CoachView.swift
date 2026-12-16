import SwiftUI

struct ChatTurn: Codable, Identifiable, Hashable {
    var id = UUID()
    var role: String   // "user" | "assistant"
    var text: String
}

struct CoachView: View {
    @EnvironmentObject var store: Store
    @EnvironmentObject var ai: AISettings
    @State private var turns: [ChatTurn] = []
    @State private var input = ""
    @State private var busy = false
    @State private var error = ""
    @State private var task: Task<Void, Never>?

    private let key = "cutlog.chat.v1"
    private let suggestions = ["How am I doing this week?", "What should I eat for the rest of today?", "Am I getting enough protein?", "Is my weight trending right?"]

    var body: some View {
        VStack(spacing: 0) {
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 8) {
                        if turns.isEmpty {
                            Text("Ask \(ai.provider.label.components(separatedBy: " (").first ?? "your AI") about your log. It sees your targets, today's food and the last 30 days.")
                                .foregroundStyle(.secondary).padding(.bottom, 4)
                            ForEach(suggestions, id: \.self) { s in
                                Button(s) { send(s) }.buttonStyle(.bordered)
                            }
                        }
                        ForEach(turns) { t in
                            Text(t.text)
                                .padding(10)
                                .background(t.role == "user" ? Color.accentColor.opacity(0.15) : Color.gray.opacity(0.15))
                                .clipShape(RoundedRectangle(cornerRadius: 12))
                                .frame(maxWidth: .infinity, alignment: t.role == "user" ? .trailing : .leading)
                                .id(t.id)
                        }
                        if busy { ProgressView().padding(.leading) }
                        if !error.isEmpty { Text(error).foregroundStyle(.red).font(.callout) }
                    }
                    .padding()
                }
                .onChange(of: turns.count) {
                    if let last = turns.last { withAnimation { proxy.scrollTo(last.id, anchor: .bottom) } }
                }
            }
            Divider()
            HStack(alignment: .bottom) {
                TextField("Ask your coach…", text: $input, axis: .vertical).lineLimit(1...4).textFieldStyle(.roundedBorder)
                if busy {
                    Button { task?.cancel(); busy = false } label: { Image(systemName: "stop.circle.fill").font(.title2) }
                } else {
                    Button { send(input) } label: { Image(systemName: "arrow.up.circle.fill").font(.title2) }
                        .disabled(input.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }.padding(8)
        }
        .navigationTitle("Coach")
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Menu {
                    ForEach(Provider.allCases) { p in
                        Button { ai.provider = p } label: { Label(p.label, systemImage: ai.provider == p ? "checkmark" : "") }
                    }
                    Divider()
                    Button("Clear chat", role: .destructive) { turns = []; persist() }
                } label: { Image(systemName: "ellipsis.circle") }
            }
        }
        .onAppear { restore() }
    }

    private func send(_ text: String) {
        let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !t.isEmpty, !busy else { return }
        error = ""; input = ""
        turns.append(ChatTurn(role: "user", text: t))
        busy = true
        let cfg = ai.current()
        let system = Prompts.coach(store)
        let msgs = turns.suffix(16).map { LLMMessage(role: $0.role == "user" ? .user : .assistant, text: $0.text) }
        task = Task {
            do {
                let r = try await LLM.complete(cfg, system: system, messages: Array(msgs), maxTokens: 4000)
                turns.append(ChatTurn(role: "assistant", text: r.trimmingCharacters(in: .whitespacesAndNewlines)))
                persist()
            } catch { if !Task.isCancelled { self.error = error.localizedDescription } }
            busy = false
        }
    }

    private func persist() {
        if let d = try? JSONEncoder().encode(Array(turns.suffix(30))) { UserDefaults.standard.set(d, forKey: key) }
    }
    private func restore() {
        if turns.isEmpty, let d = UserDefaults.standard.data(forKey: key), let t = try? JSONDecoder().decode([ChatTurn].self, from: d) { turns = t }
    }
}

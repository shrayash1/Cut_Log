import Foundation
import Security

// MARK: - Providers

enum Provider: String, CaseIterable, Identifiable, Codable {
    case anthropic, openai, gemini, custom

    var id: String { rawValue }

    var label: String {
        switch self {
        case .anthropic: return "Claude (Anthropic)"
        case .openai: return "ChatGPT (OpenAI)"
        case .gemini: return "Gemini (Google)"
        case .custom: return "Other (OpenAI-compatible)"
        }
    }

    var defaultModel: String {
        switch self {
        case .anthropic: return "claude-opus-5-5"
        case .openai: return "gpt-4o"
        case .gemini: return "gemini-2.5-flash"
        case .custom: return ""
        }
    }

    var defaultBaseURL: String {
        switch self {
        case .openai: return "https://api.openai.com/v1"
        case .custom: return "https://openrouter.ai/api/v1"
        default: return ""
        }
    }

    var keyHelp: String {
        switch self {
        case .anthropic: return "Key from console.anthropic.com"
        case .openai: return "Key from platform.openai.com/api-keys"
        case .gemini: return "Key from aistudio.google.com/apikey"
        case .custom: return "Key for your provider (OpenRouter, Groq, Together, a local server, ...). Leave blank if it needs none."
        }
    }

    var needsKey: Bool { self != .custom }
}

// MARK: - Keychain

enum Keychain {
    private static let service = "cutlog.apikeys"

    static func get(_ account: String) -> String {
        let q: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var out: AnyObject?
        if SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess,
           let d = out as? Data, let s = String(data: d, encoding: .utf8) { return s }
        // Fallback store, used only if the Keychain refused the write on this device
        return UserDefaults.standard.string(forKey: "fallbackkey." + account) ?? ""
    }

    static func set(_ value: String, _ account: String) {
        let base: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
        SecItemDelete(base as CFDictionary)
        UserDefaults.standard.removeObject(forKey: "fallbackkey." + account)
        if value.isEmpty { return }
        var add = base
        add[kSecValueData as String] = Data(value.utf8)
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        if SecItemAdd(add as CFDictionary, nil) != errSecSuccess {
            UserDefaults.standard.set(value, forKey: "fallbackkey." + account)
        }
    }
}

// MARK: - Settings (provider, model, base URL in UserDefaults; keys in Keychain)

@MainActor
final class AISettings: ObservableObject {
    @Published var provider: Provider {
        didSet { UserDefaults.standard.set(provider.rawValue, forKey: "ai.provider") }
    }
    @Published var models: [String: String] {
        didSet { UserDefaults.standard.set(models, forKey: "ai.models") }
    }
    @Published var baseURLs: [String: String] {
        didSet { UserDefaults.standard.set(baseURLs, forKey: "ai.baseurls") }
    }

    init() {
        let d = UserDefaults.standard
        provider = Provider(rawValue: d.string(forKey: "ai.provider") ?? "") ?? .anthropic
        models = (d.dictionary(forKey: "ai.models") as? [String: String]) ?? [:]
        baseURLs = (d.dictionary(forKey: "ai.baseurls") as? [String: String]) ?? [:]
    }

    func model(_ p: Provider) -> String {
        let m = (models[p.rawValue] ?? "").trimmingCharacters(in: .whitespaces)
        return m.isEmpty ? p.defaultModel : m
    }

    func baseURL(_ p: Provider) -> String {
        let u = (baseURLs[p.rawValue] ?? "").trimmingCharacters(in: .whitespaces)
        return u.isEmpty ? p.defaultBaseURL : u
    }

    func key(_ p: Provider) -> String { Keychain.get(p.rawValue) }
    func setKey(_ k: String, _ p: Provider) {
        Keychain.set(k.trimmingCharacters(in: .whitespacesAndNewlines), p.rawValue)
        objectWillChange.send()
    }

    var ready: Bool { !provider.needsKey || !key(provider).isEmpty }

    func current() -> LLMConfig {
        LLMConfig(provider: provider, model: model(provider), apiKey: key(provider), baseURL: baseURL(provider))
    }
}

struct LLMConfig {
    var provider: Provider
    var model: String
    var apiKey: String
    var baseURL: String
}

// MARK: - Client

struct LLMMessage {
    enum Role: String { case user, assistant }
    var role: Role
    var text: String
    var jpeg: Data? = nil
}

enum LLMError: LocalizedError {
    case noKey(String)
    case badURL
    case http(Int, String)
    case bad(String)

    var errorDescription: String? {
        switch self {
        case .noKey(let p): return "Add your \(p) API key in Settings first."
        case .badURL: return "The base URL in Settings isn't valid."
        case .http(let c, let b): return "The AI service returned an error (\(c)). \(b)"
        case .bad(let s): return s
        }
    }
}

enum LLM {
    /// One request/response. The app keeps no server state, so callers re-send the context each time.
    static func complete(_ cfg: LLMConfig, system: String?, messages: [LLMMessage], maxTokens: Int = 8000) async throws -> String {
        if cfg.provider.needsKey && cfg.apiKey.isEmpty { throw LLMError.noKey(cfg.provider.label) }
        if cfg.model.isEmpty { throw LLMError.bad("Set a model name in Settings.") }
        let (req, parse) = try build(cfg, system: system, messages: messages, maxTokens: maxTokens)
        let (data, resp) = try await URLSession.shared.data(for: req)
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        if code < 200 || code >= 300 {
            let body = String(data: data, encoding: .utf8) ?? ""
            throw LLMError.http(code, String(body.prefix(400)))
        }
        guard let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else {
            throw LLMError.bad("The AI service sent something unreadable.")
        }
        return try parse(json)
    }

    private static func build(_ cfg: LLMConfig, system: String?, messages: [LLMMessage], maxTokens: Int)
        throws -> (URLRequest, ([String: Any]) throws -> String) {
        var req: URLRequest
        var body: [String: Any]

        switch cfg.provider {
        case .anthropic:
            req = URLRequest(url: URL(string: "https://api.anthropic.com/v1/messages")!)
            req.setValue(cfg.apiKey, forHTTPHeaderField: "x-api-key")
            req.setValue("2026-10-21", forHTTPHeaderField: "anthropic-version")
            body = ["model": cfg.model, "max_tokens": maxTokens]
            if let s = system, !s.isEmpty { body["system"] = s }
            body["messages"] = messages.map { m -> [String: Any] in
                var parts: [[String: Any]] = []
                if let j = m.jpeg {
                    parts.append(["type": "image",
                                  "source": ["type": "base64", "media_type": "image/jpeg", "data": j.base64EncodedString()]])
                }
                parts.append(["type": "text", "text": m.text])
                return ["role": m.role.rawValue, "content": parts]
            }
            return (finish(req, body), { json in
                if (json["stop_reason"] as? String) == "refusal" {
                    throw LLMError.bad("Claude declined to answer that.")
                }
                let blocks = json["content"] as? [[String: Any]] ?? []
                let text = blocks.filter { ($0["type"] as? String) == "text" }.compactMap { $0["text"] as? String }.joined()
                if text.isEmpty { throw LLMError.bad("Claude sent an empty reply.") }
                return text
            })

        case .openai, .custom:
            var base = cfg.baseURL
            while base.hasSuffix("/") { base.removeLast() }
            guard let url = URL(string: base + "/chat/completions") else { throw LLMError.badURL }
            req = URLRequest(url: url)
            if !cfg.apiKey.isEmpty { req.setValue("Bearer " + cfg.apiKey, forHTTPHeaderField: "Authorization") }
            var msgs: [[String: Any]] = []
            if let s = system, !s.isEmpty { msgs.append(["role": "system", "content": s]) }
            for m in messages {
                if let j = m.jpeg {
                    msgs.append(["role": m.role.rawValue, "content": [
                        ["type": "text", "text": m.text],
                        ["type": "image_url", "image_url": ["url": "data:image/jpeg;base64," + j.base64EncodedString()]],
                    ]])
                } else {
                    msgs.append(["role": m.role.rawValue, "content": m.text])
                }
            }
            body = ["model": cfg.model, "messages": msgs]
            return (finish(req, body), { json in
                let choices = json["choices"] as? [[String: Any]] ?? []
                let msg = choices.first?["message"] as? [String: Any]
                if let s = msg?["content"] as? String, !s.isEmpty { return s }
                if let arr = msg?["content"] as? [[String: Any]] {
                    let s = arr.compactMap { $0["text"] as? String }.joined()
                    if !s.isEmpty { return s }
                }
                throw LLMError.bad("The AI sent an empty reply.")
            })

        case .gemini:
            let m = cfg.model.hasPrefix("models/") ? String(cfg.model.dropFirst(7)) : cfg.model
            guard let url = URL(string: "https://generativelanguage.googleapis.com/v1beta/models/\(m):generateContent") else {
                throw LLMError.badURL
            }
            req = URLRequest(url: url)
            req.setValue(cfg.apiKey, forHTTPHeaderField: "x-goog-api-key")
            body = [:]
            if let s = system, !s.isEmpty { body["systemInstruction"] = ["parts": [["text": s]]] }
            body["contents"] = messages.map { m -> [String: Any] in
                var parts: [[String: Any]] = []
                if let j = m.jpeg { parts.append(["inlineData": ["mimeType": "image/jpeg", "data": j.base64EncodedString()]]) }
                parts.append(["text": m.text])
                return ["role": m.role == .user ? "user" : "model", "parts": parts]
            }
            return (finish(req, body), { json in
                if let fb = json["promptFeedback"] as? [String: Any], let r = fb["blockReason"] as? String {
                    throw LLMError.bad("Gemini blocked that request (\(r)).")
                }
                let cands = json["candidates"] as? [[String: Any]] ?? []
                let parts = (cands.first?["content"] as? [String: Any])?["parts"] as? [[String: Any]] ?? []
                let text = parts.compactMap { $0["text"] as? String }.joined()
                if text.isEmpty { throw LLMError.bad("Gemini sent an empty reply.") }
                return text
            })
        }
    }

    private static func finish(_ r: URLRequest, _ body: [String: Any]) -> URLRequest {
        var req = r
        req.httpMethod = "POST"
        req.timeoutInterval = 180
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try? JSONSerialization.data(withJSONObject: body)
        return req
    }

    // MARK: JSON-only replies

    /// Pulls the first {...} object out of a reply (models sometimes wrap JSON in prose or code fences).
    static func jsonObject(from text: String) -> [String: Any]? {
        guard let a = text.firstIndex(of: "{"), let b = text.lastIndex(of: "}"), a < b else { return nil }
        let slice = String(text[a...b])
        return (try? JSONSerialization.jsonObject(with: Data(slice.utf8))) as? [String: Any]
    }

    static func number(_ v: Any?) -> Double {
        if let d = v as? Double { return d }
        if let i = v as? Int { return Double(i) }
        if let s = v as? String { return Double(s.filter { "0123456789.-".contains($0) }) ?? 0 }
        return 0
    }
}

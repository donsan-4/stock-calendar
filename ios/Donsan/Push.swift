import UIKit
import UserNotifications

/// 푸시 알림: 애플(APNs) 토큰을 돈산 중계 서버(Cloudflare Workers)에 등록한다. 보내는 쪽도 같은 서버.
enum Push {
    static let relay = URL(string: "https://donsan-relay.donsan.workers.dev")!

    /// 받을 알림 종류. 서버(relay/src/push.js)의 TOPICS 와 이름을 맞출 것
    static let topics: [(id: String, title: String, detail: String, on: Bool)] = [
        ("brief", "1분시황", "장전·장후 1분시황이 올라오면", true),
        ("alert", "시장 급변 알림", "지수 급락·급등, 큰 속보", true),
        ("event", "주요 일정", "FOMC·CPI 같은 큰 일정 전날 저녁", false),
    ]

    static var pendingURL: URL?

    static var token: String? {
        get { UserDefaults.standard.string(forKey: "apnsToken") }
        set { UserDefaults.standard.set(newValue, forKey: "apnsToken") }
    }

    static func isOn(_ id: String) -> Bool {
        let d = UserDefaults.standard
        if d.object(forKey: "topic.\(id)") == nil { return topics.first { $0.id == id }?.on ?? false }
        return d.bool(forKey: "topic.\(id)")
    }

    static func set(_ id: String, _ on: Bool) {
        UserDefaults.standard.set(on, forKey: "topic.\(id)")
        Task { await sync() }
    }

    static func askPermission() {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { ok, _ in
            if ok { DispatchQueue.main.async { UIApplication.shared.registerForRemoteNotifications() } }
        }
    }

    /// 서버에 토큰과 고른 알림 종류를 알림(하나도 안 고르면 서버에서 지움)
    static func sync() async {
        guard let token else { return }
        let chosen = topics.map(\.id).filter(isOn)
        var req = URLRequest(url: relay.appendingPathComponent("v1/push/register"))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try? JSONSerialization.data(withJSONObject: ["kind": "apns", "token": token, "topics": chosen])
        _ = try? await URLSession.shared.data(for: req)
    }
}

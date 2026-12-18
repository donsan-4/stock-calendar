import SwiftUI
import UserNotifications

/// 앱 설정: 알림 종류 고르기 · 투자 참고 고지 · 개인정보처리방침
struct SettingsView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    @State private var status: UNAuthorizationStatus = .notDetermined
    @State private var on: [String: Bool] = Dictionary(uniqueKeysWithValues: Push.topics.map { ($0.id, Push.isOn($0.id)) })

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    if status == .denied {
                        Button("설정 앱에서 알림 켜기") {
                            if let u = URL(string: UIApplication.openSettingsURLString) { openURL(u) }
                        }
                    } else if status == .notDetermined {
                        Button("알림 받기") { Push.askPermission(); refresh(after: 1.5) }
                    }
                    ForEach(Push.topics, id: \.id) { t in
                        Toggle(isOn: Binding(get: { on[t.id] ?? false }, set: { v in on[t.id] = v; Push.set(t.id, v) })) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(t.title)
                                Text(t.detail).font(.caption).foregroundStyle(.secondary)
                            }
                        }
                        .disabled(status == .denied)
                    }
                } header: {
                    Text("알림")
                } footer: {
                    Text("알림은 하루 몇 번만 보내요. 밤 10시~아침 7시엔 소리 없이 와요.")
                }

                Section("안내") {
                    Text(AppInfo.disclaimer).font(.footnote).foregroundStyle(.secondary)
                    Link("개인정보처리방침", destination: URL(string: "https://donsan.kr/privacy.html")!)
                    Link("텔레그램 '돈산 국장 실시간 뉴스'", destination: URL(string: "https://t.me/donsan4")!)
                }

                Section {
                    LabeledContent("버전", value: AppInfo.version)
                }
            }
            .navigationTitle("설정")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("닫기") { dismiss() } } }
            .onAppear { refresh(after: 0) }
        }
    }

    private func refresh(after s: Double) {
        DispatchQueue.main.asyncAfter(deadline: .now() + s) {
            UNUserNotificationCenter.current().getNotificationSettings { st in
                DispatchQueue.main.async { status = st.authorizationStatus }
            }
        }
    }
}

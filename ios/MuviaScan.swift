import AVFoundation
import RoomPlan
import UIKit
import simd

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        let window = UIWindow(frame: UIScreen.main.bounds)
        window.rootViewController = Scanner()
        window.makeKeyAndVisible()
        self.window = window
        return true
    }

    func application(_ app: UIApplication, open url: URL,
                     options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        guard url.scheme == "muviascan", url.host == "scan" else { return false }
        return receive(url)
    }

    func application(_ application: UIApplication, continue userActivity: NSUserActivity,
                     restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void) -> Bool {
        guard userActivity.activityType == NSUserActivityTypeBrowsingWeb,
              let url = userActivity.webpageURL, url.host == "appclip.apple.com" else { return false }
        return receive(url)
    }

    private func receive(_ url: URL) -> Bool {
        guard let scanner = window?.rootViewController as? Scanner,
              let request = ScanRequest(url) else { return false }
        scanner.prepare(request)
        return true
    }
}

struct ScanRequest {
    let origin: String
    let token: String
    let local: Bool

    init?(_ url: URL) {
        let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems
        guard let token = items?.first(where: { $0.name == "session" })?.value,
              token.range(of: "^[a-f0-9]{32}$", options: .regularExpression) != nil,
              let origin = items?.first(where: { $0.name == "origin" })?.value else { return nil }
        let sites = ["https://app.getmuvia.com", "https://getmuvia-app.web.app",
                     "https://getmuvia-app.firebaseapp.com", "https://getmuvia-dev.web.app"]
        let isLocal = !sites.contains(origin)
        if isLocal {
            #if APPCLIP
            return nil
            #else
            guard origin.range(of: #"\Ahttps?://192\.168\.[0-9]{1,3}\.[0-9]{1,3}:[0-9]{2,5}\z"#,
                               options: .regularExpression) != nil else { return nil }
            #endif
        }
        self.origin = origin
        self.local = isLocal
        self.token = token
    }
}

private struct Element: Encodable {
    let x, y, z, yaw, width, height: Float
    let depth: Float?
    let category, kind: String?

    init(_ transform: simd_float4x4, _ dimensions: SIMD3<Float>,
         category: String? = nil, kind: String? = nil) {
        let center = transform.columns.3
        let axis = transform.columns.0
        x = center.x
        y = center.y
        z = center.z
        yaw = atan2(-axis.z, axis.x)
        width = dimensions.x
        height = dimensions.y
        depth = category == nil ? nil : dimensions.z
        self.category = category
        self.kind = kind
    }
}

private struct FloorVertex: Encodable {
    let x, y, z: Float

    init(_ point: SIMD4<Float>) {
        x = point.x
        y = point.y
        z = point.z
    }
}

private struct Scan: Encodable {
    let format = "muvia.roomplan.v1"
    let walls, openings, objects: [Element]
    let floors: [[FloorVertex]]

    init(_ room: CapturedRoom) {
        if #available(iOS 17.0, *) {
            floors = room.floors.map { floor in
                var corners = floor.polygonCorners
                if corners.isEmpty {
                    let half = floor.dimensions / 2
                    corners = [SIMD3(-half.x, -half.y, 0), SIMD3(half.x, -half.y, 0),
                               SIMD3(half.x, half.y, 0), SIMD3(-half.x, half.y, 0)]
                }
                return corners.map { FloorVertex(floor.transform * SIMD4<Float>($0, 1)) }
            }
        } else {
            floors = []
        }
        walls = room.walls.map { Element($0.transform, $0.dimensions) }
        let doors = (room.doors + room.openings).map {
            Element($0.transform, $0.dimensions, kind: "door")
        }
        openings = doors + room.windows.map { Element($0.transform, $0.dimensions, kind: "window") }
        objects = room.objects.map {
            Element($0.transform, $0.dimensions, category: String(describing: $0.category))
        }
    }
}

final class Scanner: UIViewController, RoomCaptureViewDelegate {
    private var request: ScanRequest?

    func prepare(_ next: ScanRequest) {
        loadViewIfNeeded()
        guard RoomCaptureSession.isSupported else { return }
        guard capture == nil || result != nil else { return }
        request = next
        result = nil
        capture?.removeFromSuperview()
        capture = nil
        ready("Muvia Scan")
    }
    private let status = UILabel()
    private let buttons = UIStackView()
    private let stage = UIView()
    private var capture: RoomCaptureView?
    private var result: CapturedRoom?

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        status.numberOfLines = 0
        status.textAlignment = .center
        status.font = .preferredFont(forTextStyle: .body)
        status.adjustsFontForContentSizeCategory = true
        buttons.distribution = .fillEqually
        buttons.axis = .vertical
        let stack = UIStackView(arrangedSubviews: [status, stage, buttons])
        stack.axis = .vertical
        stack.spacing = UIStackView.spacingUseSystem
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        let guide = view.layoutMarginsGuide
        NSLayoutConstraint.activate([
            stack.leadingAnchor.constraint(equalTo: guide.leadingAnchor),
            stack.trailingAnchor.constraint(equalTo: guide.trailingAnchor),
            stack.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            stack.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor),
            buttons.heightAnchor.constraint(greaterThanOrEqualToConstant: 48)
        ])
        guard RoomCaptureSession.isSupported else {
            status.text = "Muvia Scan requiere un iPhone con LiDAR compatible con RoomPlan."
            return
        }
        ready("Muvia Scan")
    }

    private func button(_ title: String, _ action: Selector) {
        let control = UIButton(type: .system)
        control.setTitle(title, for: .normal)
        control.titleLabel?.numberOfLines = 2
        control.titleLabel?.textAlignment = .center
        control.addTarget(self, action: action, for: .touchUpInside)
        buttons.addArrangedSubview(control)
    }

    private func ready(_ message: String) {
        buttons.arrangedSubviews.forEach { $0.removeFromSuperview() }
        status.text = message
        button("Escanear habitación", #selector(authorize))
    }

    @objc private func authorize() {
        buttons.isUserInteractionEnabled = false
        AVCaptureDevice.requestAccess(for: .video) { [weak self] allowed in
            DispatchQueue.main.async {
                self?.buttons.isUserInteractionEnabled = true
                if allowed {
                    self?.start()
                } else {
                    self?.ready("Activa la cámara para Muvia Scan en Ajustes y vuelve a intentarlo.")
                }
            }
        }
    }

    private func start() {
        result = nil
        capture?.delegate = nil
        capture?.removeFromSuperview()
        let next = RoomCaptureView(frame: stage.bounds)
        next.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        stage.addSubview(next)
        capture = next
        next.delegate = self
        status.text = "Mueve el iPhone despacio."
        buttons.arrangedSubviews.forEach { $0.removeFromSuperview() }
        button("Finalizar", #selector(stop))
        next.captureSession.run(configuration: RoomCaptureSession.Configuration())
    }

    @objc private func stop() {
        buttons.arrangedSubviews.forEach { $0.removeFromSuperview() }
        status.text = "Procesando…"
        capture?.captureSession.stop()
    }

    func captureView(shouldPresent roomDataForProcessing: CapturedRoomData, error: Error?) -> Bool {
        if let error = error {
            ready(error.localizedDescription)
            return false
        }
        return true
    }

    func captureView(didPresent processedResult: CapturedRoom, error: Error?) {
        if let error = error {
            ready(error.localizedDescription)
            return
        }
        result = processedResult
        let room = processedResult
        buttons.arrangedSubviews.forEach { $0.removeFromSuperview() }
        status.text = "\(room.walls.count) paredes · \(room.windows.count) ventanas · " +
              "\(room.doors.count + room.openings.count) pasos · \(room.objects.count) objetos"
        button("Guardar en Muvia", #selector(openRoom))
        button("Volver a escanear", #selector(authorize))
        button("JSON", #selector(exportJSON))
        button("USDZ", #selector(exportUSDZ))
    }

    @objc private func openRoom() {
        if let request = request, request.local {
            let alert = UIAlertController(title: "¿Compartir el plano?",
                                          message: request.origin, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "Cancelar", style: .cancel))
            alert.addAction(UIAlertAction(title: "Guardar", style: .default) { [weak self] _ in
                self?.sendRoom(request)
            })
            present(alert, animated: true)
            return
        }
        sendRoom(request)
    }

    private func sendRoom(_ request: ScanRequest?) {
        guard let room = result else { return }
        do {
            let payload = try JSONEncoder().encode(Scan(room)).base64EncodedString()
                .replacingOccurrences(of: "+", with: "-")
                .replacingOccurrences(of: "/", with: "_")
                .replacingOccurrences(of: "=", with: "")
            let origin = request?.origin ?? "https://app.getmuvia.com"
            let session = request.map { "&session=" + $0.token } ?? ""
            guard payload.count <= 64000,
                  let url = URL(string: origin + "/virtual-room#muvia-scan=" + payload + session)
            else {
                status.text = "Plano demasiado grande. Usa JSON para importarlo en Muvia."
                return
            }
            UIApplication.shared.open(url, options: [:]) { [weak self] opened in
                if !opened {
                    self?.status.text = "No se pudo abrir Muvia. Guarda el JSON e impórtalo en la web."
                }
            }
        } catch {
            status.text = error.localizedDescription
        }
    }

    @objc private func exportJSON() { share("json") }
    @objc private func exportUSDZ() { share("usdz") }

    private func share(_ suffix: String) {
        guard let room = result else { return }
        let file = FileManager.default.temporaryDirectory
            .appendingPathComponent("Muvia-\(UUID().uuidString).\(suffix)")
        do {
            if suffix == "json" {
                try JSONEncoder().encode(Scan(room)).write(to: file, options: .atomic)
            } else {
                try room.export(to: file, exportOptions: .parametric)
            }
            let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
            sheet.popoverPresentationController?.sourceView = buttons
            sheet.completionWithItemsHandler = { _, _, _, _ in
                try? FileManager.default.removeItem(at: file)
            }
            present(sheet, animated: true)
        } catch {
            status.text = error.localizedDescription
        }
    }
}

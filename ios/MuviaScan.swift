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

private struct Scan: Encodable {
    let format = "muvia.roomplan.v1"
    let walls, openings, objects: [Element]

    init(_ room: CapturedRoom) {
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
        ready("Muvia Scan\nEscanea una habitación rectangular. Incluye todas las paredes y esquinas.")
    }

    private func button(_ title: String, _ action: Selector) {
        let control = UIButton(type: .system)
        control.setTitle(title, for: .normal)
        control.addTarget(self, action: action, for: .touchUpInside)
        buttons.addArrangedSubview(control)
    }

    private func ready(_ message: String) {
        buttons.arrangedSubviews.forEach { $0.removeFromSuperview() }
        status.text = message
        button("Escanear", #selector(authorize))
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
        status.text = "Recorre la habitación despacio y apunta hacia cada pared."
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
        ready("\(room.walls.count) paredes · \(room.windows.count) ventanas · " +
              "\(room.doors.count + room.openings.count) pasos · \(room.objects.count) objetos\n" +
              "Abre el plano en Muvia o guarda una copia en Archivos.")
        #if APPCLIP
        button("Abrir Muvia", #selector(openRoom))
        #else
        button("Muvia", #selector(openRoom))
        #endif
        button("JSON", #selector(exportJSON))
        button("USDZ", #selector(exportUSDZ))
    }

    @objc private func openRoom() {
        guard let room = result else { return }
        do {
            let payload = try JSONEncoder().encode(Scan(room)).base64EncodedString()
                .replacingOccurrences(of: "+", with: "-")
                .replacingOccurrences(of: "/", with: "_")
                .replacingOccurrences(of: "=", with: "")
            guard payload.count <= 64000,
                  let url = URL(string: "https://app.getmuvia.com/virtual-room#muvia-scan=" + payload)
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

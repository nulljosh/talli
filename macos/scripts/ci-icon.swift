// The app's icon as this Mac draws it, at Finder and Dock sizes: ci-icon <Talli.app> <out folder>
import AppKit
let icon = NSWorkspace.shared.icon(forFile: CommandLine.arguments[1])
for size in [32, 128, 512] {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    icon.draw(in: NSRect(x: 0, y: 0, width: size, height: size))
    try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "\(CommandLine.arguments[2])/icon-\(size).png"))
}

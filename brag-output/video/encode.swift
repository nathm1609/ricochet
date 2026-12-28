// swiftc encode.swift && ./encode <dossier d’images> <son.wav> <sortie.mp4> : H.264 + AAC, sans dépendance.
import AVFoundation
import AppKit
let a = CommandLine.arguments, dir = a[1], out = URL(fileURLWithPath: a[3])
let files = try FileManager.default.contentsOfDirectory(atPath: dir).filter { $0.hasSuffix(".jpg") }.sorted()
try? FileManager.default.removeItem(at: out)
let w = try AVAssetWriter(outputURL: out, fileType: .mp4); w.shouldOptimizeForNetworkUse = true
let v = AVAssetWriterInput(mediaType: .video, outputSettings: [AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: 1920, AVVideoHeightKey: 1080,
  AVVideoColorPropertiesKey: [AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2, AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2, AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2],
  AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 7_000_000, AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel]])
let px = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: v, sourcePixelBufferAttributes: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, kCVPixelBufferWidthKey as String: 1920, kCVPixelBufferHeightKey as String: 1080])
let s = AVAssetWriterInput(mediaType: .audio, outputSettings: [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 48000, AVNumberOfChannelsKey: 2, AVEncoderBitRateKey: 192_000])
w.add(v); w.add(s); w.startWriting(); w.startSession(atSourceTime: .zero)
let asset = AVURLAsset(url: URL(fileURLWithPath: a[2])), reader = try AVAssetReader(asset: asset)
let track = AVAssetReaderTrackOutput(track: asset.tracks(withMediaType: .audio)[0], outputSettings: [AVFormatIDKey: kAudioFormatLinearPCM, AVLinearPCMBitDepthKey: 16, AVLinearPCMIsFloatKey: false, AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false])
reader.add(track); reader.startReading()
let g = DispatchGroup(); g.enter(); g.enter()
s.requestMediaDataWhenReady(on: DispatchQueue(label: "son")) { while s.isReadyForMoreMediaData { if let b = track.copyNextSampleBuffer() { s.append(b) } else { s.markAsFinished(); g.leave(); return } } }
var n = 0
v.requestMediaDataWhenReady(on: DispatchQueue(label: "image")) { while v.isReadyForMoreMediaData {
  if n == files.count { v.markAsFinished(); g.leave(); return }
  autoreleasepool {
    let img = NSBitmapImageRep(data: try! Data(contentsOf: URL(fileURLWithPath: dir + "/" + files[n])))!.cgImage!
    var b: CVPixelBuffer?; CVPixelBufferPoolCreatePixelBuffer(nil, px.pixelBufferPool!, &b); CVPixelBufferLockBaseAddress(b!, [])
    CGContext(data: CVPixelBufferGetBaseAddress(b!), width: 1920, height: 1080, bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(b!), space: img.colorSpace!, bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)!.draw(img, in: CGRect(x: 0, y: 0, width: 1920, height: 1080))
    CVPixelBufferUnlockBaseAddress(b!, []); px.append(b!, withPresentationTime: CMTime(value: Int64(n), timescale: 30)); n += 1
  } } }
g.wait(); let done = DispatchSemaphore(value: 0); w.finishWriting { done.signal() }; done.wait()
print(w.status == .completed ? "ok, \(n) images" : "échec : \(String(describing: w.error))"); exit(w.status == .completed ? 0 : 1)

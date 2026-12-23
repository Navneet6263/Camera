import ExpoModulesCore

/**
 Same API as the Android module (see src/core/engine/contract.ts).
 Every call throws ERR_NOT_IMPLEMENTED until the AVFoundation body is written,
 so the iOS app compiles and the JS side can handle the error today.
 */
public class VideoEngineModule: Module {
  public func definition() -> ModuleDefinition {
    Name("VideoEngine")

    Events("onExportProgress", "onThermalStateChange")

    AsyncFunction("probe") { (uri: String) throws -> [String: Any] in
      throw NotImplementedException("probe")
    }

    AsyncFunction("getEncoderCapabilities") { () throws -> [String: Any] in
      throw NotImplementedException("getEncoderCapabilities")
    }

    AsyncFunction("exportVariant") { (job: ExportJobRecord) throws -> [String: Any] in
      throw NotImplementedException("exportVariant")
    }

    AsyncFunction("cancel") { (jobId: String) throws in
      throw NotImplementedException("cancel")
    }

    AsyncFunction("extractFrame") {
      (uri: String, timeMs: Double, maxSize: Int, outputUri: String) throws -> [String: Any] in
      throw NotImplementedException("extractFrame")
    }

    AsyncFunction("measureFrames") {
      (uri: String, timesMs: [Double], size: Int) throws -> [[String: Any]] in
      throw NotImplementedException("measureFrames")
    }

    AsyncFunction("analyzeAudio") { (uri: String, windowMs: Int) throws -> [String: Any] in
      throw NotImplementedException("analyzeAudio")
    }

    // iOS has no foreground services; background export will use a background task instead.
    AsyncFunction("startExportService") { (title: String, text: String) in
    }

    AsyncFunction("stopExportService") { () in
    }

    Function("getThermalState") { () throws -> String in
      throw NotImplementedException("getThermalState")
    }
  }
}

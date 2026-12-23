import ExpoModulesCore

// Codes must match EngineErrorCode in src/core/engine/contract.ts.

internal final class NotImplementedException: GenericException<String>, @unchecked Sendable {
  override var code: String {
    "ERR_NOT_IMPLEMENTED"
  }

  override var reason: String {
    "\(param) is not implemented yet on iOS"
  }
}

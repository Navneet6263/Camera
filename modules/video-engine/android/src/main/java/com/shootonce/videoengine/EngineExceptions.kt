package com.shootonce.videoengine

import expo.modules.kotlin.exception.CodedException

// Codes must match EngineErrorCode in src/core/engine/contract.ts.

class NotImplementedException(feature: String) :
  CodedException("ERR_NOT_IMPLEMENTED", "$feature is not implemented yet", null)

class ProbeFailedException(uri: String, cause: Throwable?) :
  CodedException("ERR_PROBE_FAILED", "Could not read video at $uri", cause)

class InvalidJobException(reason: String) :
  CodedException("ERR_INVALID_JOB", "Invalid export job: $reason", null)

class EngineBusyException :
  CodedException("ERR_ENGINE_BUSY", "Another export is running", null)

class ExportFailedException(reason: String, cause: Throwable?) :
  CodedException("ERR_EXPORT_FAILED", "Export failed: $reason", cause)

class ExportCancelledException(jobId: String) :
  CodedException("ERR_EXPORT_CANCELLED", "Export $jobId was cancelled", null)

class AnalysisFailedException(what: String, cause: Throwable?) :
  CodedException("ERR_ANALYSIS_FAILED", "Could not analyse $what", cause)

class ServiceFailedException(cause: Throwable?) :
  CodedException("ERR_SERVICE_FAILED", "Could not start the export notification", cause)

// Public surface of the fleet module (09 §11a, migration 0069): every process measures itself and writes a sample.
export { createProcessMeter, readDisk, type DiskFigures, type ProcessFigures, type ProcessMeter } from "./processMeter.ts";
export { SAMPLE_EVERY_MS, createHealthReporter, type HealthReporter, type HealthReporterOptions, type SampleSink } from "./healthReporter.ts";
export { KEEP_SAMPLES_HOURS, sweepServiceHealth } from "./sweepServiceHealth.ts";

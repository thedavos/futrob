-- Scans the table under SHARE UPDATE EXCLUSIVE, which lets ingestion keep writing.
ALTER TABLE raw_provider_observations
  VALIDATE CONSTRAINT raw_provider_observations_payload_location_check;

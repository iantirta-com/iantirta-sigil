psql karaoke-test -c "UPDATE ir_model_data 
SET name = 'state_in_od' 
WHERE module = 'base' 
  AND model = 'res.country.state' 
  AND name = 'state_in_or';"


psql karaoke-test -c "ALTER TABLE ir_module_module
ADD COLUMN IF NOT EXISTS
  test_data BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS
  iap_paid_service BOOLEAN;"


psql karaoke-test -c "DELETE FROM ir_model_data
WHERE model = 'ir.rule';"


psql karaoke-test -c "UPDATE ir_model_data
SET model = 'ir.access'
WHERE model = 'ir.model.access';"


curl -X POST "http://localhost:8069/json/2/ir.module.module/search?db=karaoke-test" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json" \
  -H "Authorization: Bearer $IANTIRTA_WORKER_API_TOKEN" \
  -d '{"args": [], "kwargs": {}}'

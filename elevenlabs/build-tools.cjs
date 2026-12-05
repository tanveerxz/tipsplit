// Writes the three ElevenLabs webhook tools in the dashboard's "Edit as JSON" layout.
// node elevenlabs/build-tools.cjs                      -> elevenlabs/tools.json (placeholders)
// node elevenlabs/build-tools.cjs TUNNEL_URL SECRET_ID -> elevenlabs/tools.local.json (gitignored)
const fs = require('fs');
const path = require('path');
const [, , baseUrl, secretId] = process.argv;
const base = (baseUrl || 'https://REPLACE-TUNNEL-URL').replace(/\/+$/, '');
const secret = secretId || 'REPLACE-WITH-ELEVENLABS-SECRET-ID';

const prop = (id, type, description) => ({
  id,
  type,
  value_type: 'llm_prompt',
  description,
  dynamic_variable: '',
  constant_value: '',
  enum: null,
  is_system_provided: false,
  required: true,
});
const NAME = prop('name', 'string', "Staff member's full name. Use {{staff_name}}.");

function tool(name, description, bodyDescription, properties) {
  return {
    type: 'webhook',
    name,
    description,
    disable_interruptions: false,
    interruption_mode: 'allow',
    force_pre_tool_speech: false,
    pre_tool_speech: 'auto',
    tool_call_sound: null,
    tool_call_sound_behavior: 'auto',
    tool_error_handling_mode: 'auto',
    execution_mode: 'immediate',
    follow_redirects: false,
    follow_redirects_allowed_domains: [],
    api_schema: {
      url: `${base}/api/voice/${name}`,
      method: 'POST',
      path_params_schema: [],
      query_params_schema: [],
      request_body_schema: {
        id: 'body',
        type: 'object',
        description: bodyDescription,
        properties,
        additional_properties: null,
        required: false,
        dynamic_variable: '',
        value_type: 'llm_prompt',
      },
      request_headers: [
        { type: 'value', name: 'Content-Type', value: 'application/json' },
        { type: 'secret', name: 'X-TipSplit-Key', secret_id: secret },
      ],
      content_type: 'application/json',
      auth_connection: null,
      mtls_auth_connection: null,
      mtls_on_token_request: false,
      response_filter: null,
    },
    assignments: [],
    response_timeout_secs: 20,
    dynamic_variables: { dynamic_variable_placeholders: {} },
    response_mocks: [],
  };
}

const tools = [
  tool(
    'get_payout',
    "Get one staff member's tip share and payment for one week: hours, role points, amount, share of the pool, pool total, payment status, rota note, their disputes, and the source of each number.",
    'Which staff member and which week to look up.',
    [NAME, prop('week', 'string', 'ISO week, formatted like 2026-W49.')],
  ),
  tool(
    'compare_weeks',
    "Compare one staff member's tips across two weeks. Returns both weeks, the change in amount and hours, and a plain explanation. Use it for 'why did I get less (or more) this week'.",
    'Which staff member and which two weeks to compare.',
    [
      NAME,
      prop('week_a', 'string', 'The earlier week, formatted like 2026-W48.'),
      prop('week_b', 'string', 'The later week, formatted like 2026-W49.'),
    ],
  ),
  tool(
    'raise_dispute',
    'Log a dispute about recorded hours for the manager to review. Moves no money. Only call after reading back name, week, claimed hours and reason, and getting an explicit yes.',
    'The dispute to log, exactly as the staff member confirmed it.',
    [
      NAME,
      prop('week', 'string', 'The week in dispute, formatted like 2026-W49.'),
      prop(
        'claimed_hours',
        'number',
        'Hours the staff member says they worked that week, as confirmed by them. From 0 to 100.',
      ),
      prop(
        'reason',
        'string',
        'Short reason in the staff member\'s words, for example "rota is missing my Saturday shift".',
      ),
    ],
  ),
];

const file = baseUrl && secretId ? 'tools.local.json' : 'tools.json';
fs.writeFileSync(path.join(__dirname, file), JSON.stringify(tools, null, 2) + '\n');
console.log('wrote elevenlabs/' + file);

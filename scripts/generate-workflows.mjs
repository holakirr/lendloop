import { writeFileSync } from "node:fs";
const helper = `const crypto = require('crypto');
function secret(name) { const value = $env[name]; if (!value || value.length < 32) throw new Error('Integration secret is not configured'); return value; }
function seal(data) { const timestamp = Math.floor(Date.now()/1000).toString(); const payload = Buffer.from(JSON.stringify(data)).toString('base64'); const signature = crypto.createHmac('sha256', secret('N8N_TO_CONVEX_SECRET')).update(timestamp + '.' + payload).digest('hex'); return {timestamp,payload,signature}; }
function open(e) { if (!e || !/^\\d{10}$/.test(e.timestamp) || Math.abs(Date.now()/1000-Number(e.timestamp))>300 || typeof e.payload!=='string' || e.payload.length>500000 || !/^[a-f0-9]{64}$/.test(e.signature)) throw new Error('Invalid or expired envelope'); const expected=crypto.createHmac('sha256',secret('CONVEX_TO_N8N_SECRET')).update(e.timestamp+'.'+e.payload).digest(); if (!crypto.timingSafeEqual(expected,Buffer.from(e.signature,'hex'))) throw new Error('Invalid signature'); return JSON.parse(Buffer.from(e.payload,'base64').toString('utf8')); }
async function call(path, data) { const url=$env.CONVEX_SITE_URL; if(!url) throw new Error('Convex URL is not configured'); const response=await this.helpers.httpRequest({method:'POST',url:url+path,body:seal(data),json:true,timeout:20000}); return open(response); }
`;
const code = (name, js, x = 260) => ({
  id: name,
  name,
  type: "n8n-nodes-base.code",
  typeVersion: 2,
  position: [x, 0],
  parameters: { jsCode: helper + js },
  retryOnFail: true,
  maxTries: 3,
  waitBetweenTries: 1000,
});
const workflow = (id, name, nodes, connections, extra = {}) => ({
  id,
  name,
  nodes,
  connections,
  active: false,
  settings: {
    executionOrder: "v1",
    timezone: "UTC",
    saveDataSuccessExecution: "none",
    saveDataErrorExecution: "all",
    saveExecutionProgress: false,
    executionTimeout: 120,
    errorWorkflow: "lendloop-errors",
    ...extra,
  },
  pinData: {},
  versionId: "00000000-0000-4000-8000-000000000001",
  tags: [],
});
const verify = code(
  "Verify and log mock notification",
  `const event=open($input.first().json.body);
if (!event || typeof event.eventId!=='string' || typeof event.loanId!=='string' || typeof event.recipient!=='string' || !['request','status','reminder'].includes(event.kind)) throw new Error('Invalid event');
// The Convex write-back atomically records the mock notification once per event.
// Recipient and status come from the stored outbox event, never from this callback.
await call.call(this,'/automation/complete',{eventId:event.eventId});
return [{json:{ok:true}}];`,
);
const notification = workflow(
  "lendloop-notifications",
  "LendLoop · request notifications",
  [
    {
      id: "webhook",
      name: "Signed request event",
      type: "n8n-nodes-base.webhook",
      typeVersion: 2,
      position: [0, 0],
      webhookId: "lendloop-events",
      parameters: {
        httpMethod: "POST",
        path: "lendloop-events",
        responseMode: "responseNode",
        options: {},
      },
    },
    verify,
    {
      id: "respond",
      name: "Acknowledge delivery",
      type: "n8n-nodes-base.respondToWebhook",
      typeVersion: 1.4,
      position: [520, 0],
      parameters: {
        respondWith: "json",
        responseBody: '={"ok":true}',
        options: {},
      },
    },
  ],
  {
    "Signed request event": {
      main: [[{ node: verify.name, type: "main", index: 0 }]],
    },
    [verify.name]: {
      main: [[{ node: "Acknowledge delivery", type: "main", index: 0 }]],
    },
  },
);
const overdueCode = code(
  "Fetch overdue and record reminders",
  `const jobs=await call.call(this,'/automation/overdue',{});
if(!Array.isArray(jobs)) throw new Error('Invalid overdue response');
let completed=0;
for(const job of jobs){ if(!job || typeof job.eventId!=='string') throw new Error('Invalid reminder'); await call.call(this,'/automation/complete',{eventId:job.eventId}); completed++; }
return [{json:{completed}}];`,
);
const overdue = workflow(
  "lendloop-overdue",
  "LendLoop · daily overdue reminders",
  [
    {
      id: "schedule",
      name: "Every day at 09 UTC",
      type: "n8n-nodes-base.scheduleTrigger",
      typeVersion: 1.2,
      position: [0, 0],
      parameters: {
        rule: {
          interval: [{ field: "cronExpression", expression: "0 9 * * *" }],
        },
      },
    },
    {
      id: "manual",
      name: "Run on demand",
      type: "n8n-nodes-base.executeWorkflowTrigger",
      typeVersion: 1.1,
      position: [0, 200],
      parameters: { inputSource: "passthrough" },
    },
    overdueCode,
  ],
  {
    "Run on demand": {
      main: [[{ node: overdueCode.name, type: "main", index: 0 }]],
    },
    "Every day at 09 UTC": {
      main: [[{ node: overdueCode.name, type: "main", index: 0 }]],
    },
  },
);
const errorCode = code(
  "Record failure reference",
  `const input=$input.first().json; const executionId=String(input.execution?.id??'unknown').slice(0,100); const workflow=String(input.workflow?.id??'unknown').slice(0,100);
await call.call(this,'/automation/error',{executionId,workflow});
return [{json:{ok:true,executionId,workflow}}];`,
);
const errors = workflow(
  "lendloop-errors",
  "LendLoop · visible workflow failures",
  [
    {
      id: "errors",
      name: "Workflow failed",
      type: "n8n-nodes-base.errorTrigger",
      typeVersion: 1,
      position: [0, 0],
      parameters: {},
    },
    errorCode,
  ],
  {
    "Workflow failed": {
      main: [[{ node: errorCode.name, type: "main", index: 0 }]],
    },
  },
  { errorWorkflow: undefined },
);
for (const [file, data] of [
  ["request-notifications", notification],
  ["overdue-reminders", overdue],
  ["error-handler", errors],
])
  writeFileSync(`n8n/${file}.json`, JSON.stringify(data, null, 2) + "\n");

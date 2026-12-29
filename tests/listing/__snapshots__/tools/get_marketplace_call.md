# get_marketplace_call

Title: Get Marketplace Call

## Annotations

```json
{
  "title": "Get Marketplace Call",
  "readOnlyHint": true,
  "destructiveHint": false,
  "idempotentHint": true,
  "openWorldHint": false
}
```

## Description

Get a Marketplace call made by your organization: its status (Running, Succeeded, Failed or TimedOut), what it was charged, the release that ran and its rows. Reading a call is free. Answers: 'Has that Marketplace run finished?', 'Show me the rest of the rows'. Returns: one page of rows per table. When more remain, nextRowOffset is the rowOffset of the next page.

## inputSchema

```json
{
  "type": "object",
  "properties": {
    "callId": {
      "type": "string",
      "description": "The call id, from run_marketplace_capability (call.id)."
    },
    "rowOffset": {
      "type": "number",
      "description": "Rows to skip in each table. Default: 0."
    },
    "maxRows": {
      "type": "number",
      "description": "Maximum rows per table, 1 to 1000. Default: 100."
    }
  },
  "required": [
    "callId"
  ]
}
```

## outputSchema

```json
{
  "type": "object",
  "properties": {
    "id": {
      "type": "string",
      "description": "The call id, for get_marketplace_call."
    },
    "provider": {
      "type": "string"
    },
    "capability": {
      "type": "string"
    },
    "options": {
      "description": "The inputs the call ran with, defaults included, by name."
    },
    "priceCents": {
      "type": "integer",
      "description": "Price of one charged call, in US cents."
    },
    "status": {
      "type": "string",
      "description": "Running, Succeeded, Failed or TimedOut."
    },
    "data": {
      "description": "The rows: an array for one table, or each table's rows under its name. Null while the call runs."
    },
    "rowsReturned": {
      "type": [
        "integer",
        "null"
      ],
      "description": "Rows with data in the whole result, not only this page. With several tables, the largest table's count. Rows of error text are not counted."
    },
    "error": {
      "type": [
        "string",
        "null"
      ],
      "description": "Why the call failed or timed out."
    },
    "created": {
      "type": "string"
    },
    "completed": {
      "type": [
        "string",
        "null"
      ]
    },
    "chargedCents": {
      "type": "integer",
      "description": "What the organization paid for this call: 0 unless it succeeded with at least one row."
    },
    "release": {
      "type": [
        "string",
        "null"
      ],
      "description": "The release that served the call, as provider/capability@rN."
    },
    "releaseWithdrawn": {
      "type": "boolean",
      "description": "True when that release was withdrawn after the call was accepted."
    },
    "nextRowOffset": {
      "type": "integer",
      "description": "Present when more rows remain: the rowOffset of the next page."
    }
  },
  "required": [
    "id",
    "provider",
    "capability",
    "priceCents",
    "status",
    "created",
    "chargedCents"
  ]
}
```

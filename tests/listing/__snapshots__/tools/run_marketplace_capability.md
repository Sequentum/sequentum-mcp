# run_marketplace_capability

Title: Run Marketplace Capability

## Annotations

```json
{
  "title": "Run Marketplace Capability",
  "readOnlyHint": false,
  "destructiveHint": false,
  "idempotentHint": false,
  "openWorldHint": true
}
```

## Description

Run a Sequentum Marketplace capability with your inputs and get its rows. This can charge your organization: a call that succeeds with at least one row costs the capability's priceCents. A call that fails, times out or returns no rows is free. Answers: 'Get the auction for this lot from the Marketplace', 'Run that data product'. The capability's inputs and price come from get_marketplace_provider; its current release always runs. Returns: done, idempotencyKey and call (status, chargedCents, release and the first 100 rows per table). The call returns within about 45 seconds. When done is false the run continues: this tool with the returned idempotencyKey and the same provider, capability and inputs gives the same call, without a second run or charge. A failed or timed-out run is a normal result with done true and the reason in call.error. ARGUMENT REQUIREMENTS: the arguments are only sufficient when the provider, the capability and each of its required inputs are unambiguous.

## inputSchema

```json
{
  "type": "object",
  "properties": {
    "provider": {
      "type": "string",
      "description": "The provider key. Example: 'example-auctions'."
    },
    "capability": {
      "type": "string",
      "description": "The capability key. Example: 'cars/auction'."
    },
    "inputs": {
      "type": "object",
      "description": "The capability's inputs by name, as get_marketplace_provider lists them. Unknown names are refused. Example: {\"lot\": \"A-1\"}."
    },
    "timeout": {
      "type": "number",
      "description": "Seconds after which the run itself is stopped, 5 to 300. Default: 60. A stopped run is TimedOut and free, and its call.data holds the rows collected until then, if any. This is not how long the tool call waits."
    },
    "idempotencyKey": {
      "type": "string",
      "description": "Identifies one run, up to 255 printable ASCII characters. For a new run, choose a new unique value, such as a UUID: with it the run can be found even if this call is cut off. Without one, a key is made and returned in the result. Send a key again to get the same run instead of a new one."
    }
  },
  "required": [
    "provider",
    "capability"
  ]
}
```

## outputSchema

```json
{
  "type": "object",
  "properties": {
    "done": {
      "type": "boolean",
      "description": "True once the run has ended, whatever its status. While false it keeps running."
    },
    "idempotencyKey": {
      "type": "string",
      "description": "Identifies this call: sending it again with the same request returns the same call."
    },
    "message": {
      "type": "string",
      "description": "How to get the result, or the rest of the rows, when this result does not hold all of it."
    },
    "call": {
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
  },
  "required": [
    "done",
    "idempotencyKey"
  ]
}
```

# search_marketplace

Title: Search Marketplace

## Annotations

```json
{
  "title": "Search Marketplace",
  "readOnlyHint": true,
  "destructiveHint": false,
  "idempotentHint": true,
  "openWorldHint": false
}
```

## Description

Find ready-made data products in the Sequentum Marketplace by the data needed. Sequentum builds and maintains them, so they run with inputs only: no agent to build or manage. Answers: 'Is there a ready-made scraper for car auctions?', 'Find earthquake data in the Marketplace'. Returns: the matching capabilities, best first, each with its provider and capability keys and its price in cents. Searching is free. get_marketplace_provider gives a match's inputs.

## inputSchema

```json
{
  "type": "object",
  "properties": {
    "query": {
      "type": "string",
      "description": "The data needed, in plain words. Example: 'used car auction by VIN'."
    },
    "limit": {
      "type": "number",
      "description": "Maximum number of results, 1 to 100. Default: 20."
    }
  },
  "required": [
    "query"
  ]
}
```

## outputSchema

```json
{
  "type": "object",
  "properties": {
    "result": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "provider": {
            "type": "string",
            "description": "The provider key."
          },
          "providerName": {
            "type": "string"
          },
          "capability": {
            "type": "string",
            "description": "The capability key."
          },
          "capabilityName": {
            "type": "string"
          },
          "category": {
            "type": "string"
          },
          "priceCents": {
            "type": "integer",
            "description": "Price of one charged call, in US cents."
          },
          "score": {
            "type": "number",
            "description": "How well the capability matches the query; higher is better."
          },
          "release": {
            "type": [
              "string",
              "null"
            ],
            "description": "The published release that serves new calls, as provider/capability@rN."
          }
        },
        "required": [
          "provider",
          "providerName",
          "capability",
          "capabilityName",
          "category",
          "priceCents",
          "score"
        ]
      },
      "description": "The matching capabilities, best first."
    }
  },
  "required": [
    "result"
  ]
}
```

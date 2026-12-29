# list_marketplace_providers

Title: List Marketplace Providers

## Annotations

```json
{
  "title": "List Marketplace Providers",
  "readOnlyHint": true,
  "destructiveHint": false,
  "idempotentHint": true,
  "openWorldHint": false
}
```

## Description

List every Sequentum Marketplace provider (usually one per website) with its capabilities and their prices in cents. Answers: 'What is in the Marketplace?', 'Which sites have ready-made data products?'. Returns: a summary per provider. search_marketplace finds capabilities for a specific need, and get_marketplace_provider gives a provider's inputs and outputs.

## inputSchema

```json
{
  "type": "object",
  "properties": {},
  "required": []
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
          "slug": {
            "type": "string",
            "description": "The provider key."
          },
          "name": {
            "type": "string"
          },
          "domain": {
            "type": [
              "string",
              "null"
            ]
          },
          "category": {
            "type": "string"
          },
          "description": {
            "type": [
              "string",
              "null"
            ]
          },
          "priceMinCents": {
            "type": "integer"
          },
          "priceMaxCents": {
            "type": "integer"
          },
          "capabilities": {
            "type": "array",
            "items": {
              "type": "object",
              "properties": {
                "key": {
                  "type": "string",
                  "description": "The capability key."
                },
                "name": {
                  "type": "string"
                },
                "priceCents": {
                  "type": "integer",
                  "description": "Price of one charged call, in US cents."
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
                "key",
                "name",
                "priceCents"
              ]
            }
          }
        },
        "required": [
          "slug",
          "name",
          "category",
          "priceMinCents",
          "priceMaxCents",
          "capabilities"
        ]
      }
    }
  },
  "required": [
    "result"
  ]
}
```

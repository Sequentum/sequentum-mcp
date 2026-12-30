# get_marketplace_provider

Title: Get Marketplace Provider

## Annotations

```json
{
  "title": "Get Marketplace Provider",
  "readOnlyHint": true,
  "destructiveHint": false,
  "idempotentHint": true,
  "openWorldHint": false
}
```

## Description

Get one Sequentum Marketplace provider: for each capability its inputs (type, whether required, default), output columns, price per call in cents, current release and a few sample rows. Answers: 'What inputs does this capability need?', 'How much does a call cost?'. run_marketplace_capability needs the capability key and the inputs given here.

## inputSchema

```json
{
  "type": "object",
  "properties": {
    "provider": {
      "type": "string",
      "description": "The provider key, from search_marketplace (provider) or list_marketplace_providers (slug)."
    }
  },
  "required": [
    "provider"
  ]
}
```

## outputSchema

```json
{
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
    "categories": {
      "type": "array",
      "items": {
        "type": "string"
      }
    },
    "description": {
      "type": [
        "string",
        "null"
      ]
    },
    "isOfficial": {
      "type": "boolean"
    },
    "status": {
      "type": "string",
      "description": "Live or Preview."
    },
    "priceMinCents": {
      "type": "integer"
    },
    "priceMaxCents": {
      "type": "integer"
    },
    "created": {
      "type": "string"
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
          "description": {
            "type": [
              "string",
              "null"
            ]
          },
          "priceCents": {
            "type": "integer",
            "description": "Price of one charged call, in US cents."
          },
          "inputs": {
            "type": "array",
            "items": {
              "type": "object",
              "properties": {
                "name": {
                  "type": "string"
                },
                "type": {
                  "type": "string",
                  "description": "string, integer, number or boolean."
                },
                "required": {
                  "type": "boolean"
                },
                "description": {
                  "type": [
                    "string",
                    "null"
                  ]
                },
                "example": {
                  "type": [
                    "string",
                    "null"
                  ],
                  "description": "Illustrative only: never used when the input is left out."
                },
                "default": {
                  "type": [
                    "string",
                    "null"
                  ],
                  "description": "The value used when the input is left out."
                }
              },
              "required": [
                "name",
                "type",
                "required"
              ]
            }
          },
          "sampleResponse": {
            "description": "Up to 3 rows per table of a sample result."
          },
          "status": {
            "type": "string",
            "description": "Live or Preview."
          },
          "release": {
            "type": [
              "string",
              "null"
            ],
            "description": "The published release that serves new calls, as provider/capability@rN."
          },
          "output": {
            "description": "The output tables, with each column's type and whether it is required."
          }
        },
        "required": [
          "key",
          "name",
          "priceCents",
          "inputs",
          "status"
        ]
      }
    }
  },
  "required": [
    "slug",
    "name",
    "category",
    "status",
    "priceMinCents",
    "priceMaxCents",
    "capabilities"
  ]
}
```

# create_space

Title: Create Space

## Annotations

```json
{
  "title": "Create Space",
  "readOnlyHint": false,
  "destructiveHint": false,
  "idempotentHint": false,
  "openWorldHint": false
}
```

## Description

Create a space (a folder of agents) in the user's organization, with default access and Private scope. Only organization administrators can create spaces; anyone else gets an Access Denied error saying so. Answers: 'Create a space called Competitors', 'Make a Sales folder'. Returns: The new space with id, name, organizationId, created and, where available, scope and access. NEXT STEP: Pass the returned id as start_agent_build's spaceId to build an agent into the new space.

## inputSchema

```json
{
  "type": "object",
  "properties": {
    "name": {
      "type": "string",
      "description": "The new space's name: 3 to 50 characters, unique in the organization (not case-sensitive). \"Commands\" and \"Command Templates\" are reserved."
    }
  },
  "required": [
    "name"
  ]
}
```

## outputSchema

```json
{
  "type": "object",
  "properties": {
    "id": {
      "type": "integer"
    },
    "name": {
      "type": "string"
    },
    "organizationId": {
      "type": "integer"
    },
    "created": {
      "type": [
        "string",
        "null"
      ]
    },
    "isDefaultAccess": {
      "type": "boolean"
    },
    "scope": {
      "type": [
        "string",
        "null"
      ],
      "description": "Private, Public or Global."
    },
    "runRetentionHours": {
      "type": [
        "integer",
        "null"
      ]
    },
    "initiatedBy": {
      "type": [
        "string",
        "null"
      ]
    },
    "access": {
      "type": "array",
      "items": {
        "type": "string"
      }
    }
  },
  "required": [
    "id",
    "name",
    "organizationId",
    "created",
    "isDefaultAccess"
  ]
}
```

# rename_space

Title: Rename Space

## Annotations

```json
{
  "title": "Rename Space",
  "readOnlyHint": false,
  "destructiveHint": false,
  "idempotentHint": true,
  "openWorldHint": false
}
```

## Description

Rename a space (a folder of agents). Only the name changes: the space keeps its id, agents, access, scope and run retention settings. Only organization administrators can rename spaces; anyone else gets an Access Denied error saying so. Renaming a space to its current name changes nothing. The Commands and Command Templates system spaces cannot be renamed. Answers: 'Rename the Sales folder to Leads', 'Call space 12 Competitors'. Returns: The renamed space with id, name, organizationId, created and, where available, scope and access.

## inputSchema

```json
{
  "type": "object",
  "properties": {
    "spaceId": {
      "type": "number",
      "description": "The ID of the space to rename. Use list_spaces or search_space_by_name to find it."
    },
    "name": {
      "type": "string",
      "description": "The new name: 3 to 50 characters, unique in the organization (not case-sensitive). \"Commands\" and \"Command Templates\" are reserved, except as a change of letter case of the space's current name."
    }
  },
  "required": [
    "spaceId",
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

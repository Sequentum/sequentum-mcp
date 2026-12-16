# move_agents_to_space

Title: Move Agents to Space

## Annotations

```json
{
  "title": "Move Agents to Space",
  "readOnlyHint": false,
  "destructiveHint": false,
  "idempotentHint": true,
  "openWorldHint": false
}
```

## Description

Move 1 to 50 existing agents into a space (a folder of agents) in one call. Each agent keeps its id, runs, schedules and files, and takes the space's permissions. Only agents can be moved, not Commands, templates or shared files, and agents cannot be moved back to Personal. Every agent is checked first: if any cannot be moved, nothing moves and the result lists each one with the reason. Needs write access to the destination space and delete access on each agent's current space. Safe to repeat: agents already in the space are listed under alreadyThere. Answers: 'Move Shop prices into the Competitors folder', 'Put these three agents in the Sales space'. Returns: spaceId, spaceName, and the lists moved, alreadyThere and failed (agentId, name, error); the result is an error when failed is not empty, and agents listed under moved did move, even when the result is an error. A timeout, server error or busy reply carries no lists and some agents may have moved: repeat the same call, which is safe, and report its lists. NEXT STEP: Tell the user which agents moved, which were already there, and which failed and why.

## inputSchema

```json
{
  "type": "object",
  "properties": {
    "spaceId": {
      "type": "number",
      "description": "The ID of the destination space. Get this from list_spaces or search_space_by_name."
    },
    "agentIds": {
      "type": "array",
      "items": {
        "type": "integer"
      },
      "minItems": 1,
      "description": "The IDs of the agents to move: 1 to 50 distinct ids. Get them from list_agents or search_agents."
    }
  },
  "required": [
    "spaceId",
    "agentIds"
  ]
}
```

## outputSchema

```json
{
  "type": "object",
  "properties": {
    "spaceId": {
      "type": "integer"
    },
    "spaceName": {
      "type": "string"
    },
    "moved": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "agentId": {
            "type": "integer"
          },
          "name": {
            "type": [
              "string",
              "null"
            ]
          }
        },
        "required": [
          "agentId",
          "name"
        ]
      }
    },
    "alreadyThere": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "agentId": {
            "type": "integer"
          },
          "name": {
            "type": [
              "string",
              "null"
            ]
          }
        },
        "required": [
          "agentId",
          "name"
        ]
      }
    },
    "failed": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "agentId": {
            "type": "integer"
          },
          "name": {
            "type": [
              "string",
              "null"
            ],
            "description": "Null when the agent was not found."
          },
          "error": {
            "type": "string"
          }
        },
        "required": [
          "agentId",
          "name",
          "error"
        ]
      }
    }
  },
  "required": [
    "spaceId",
    "spaceName",
    "moved",
    "alreadyThere",
    "failed"
  ]
}
```

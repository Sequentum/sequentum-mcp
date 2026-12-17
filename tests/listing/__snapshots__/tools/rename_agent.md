# rename_agent

Title: Rename Agent

## Annotations

```json
{
  "title": "Rename Agent",
  "readOnlyHint": false,
  "destructiveHint": false,
  "idempotentHint": true,
  "openWorldHint": false
}
```

## Description

Rename an agent. Renames one agent per call; to rename several, call it once per agent. Only the name changes: the agent keeps its id, runs, schedules, versions and access. Renaming an agent to its current name changes nothing, and a change of letter case only is allowed. Names are unique, not case-sensitive, among everything in the agent's space (a folder of agents): its agents, templates, commands and shared files; for a Personal agent, among everything its owner keeps outside a space. An archived agent must be restored first. Templates, commands and shared files cannot be renamed. If the agent has no Export Name, its export table name changes from its next run, and if the agent uses change tracking, it starts over, reporting every record as new. If more than one agent matches the name the user gave, ask which one before renaming. Answers: 'Rename the Amazon prices agent to amazon_prices', 'Call agent 1234 competitors_daily', 'Add a home_ prefix to every agent in the Retail space'. To rename many agents, follow the rename-agents skill. Returns: The renamed agent's id, name, spaceId (null for a Personal agent) and configType.

## inputSchema

```json
{
  "type": "object",
  "properties": {
    "agentId": {
      "type": "number",
      "description": "The ID of the agent to rename. Use search_agents to find it by name, get_space_agents for a space's agents, or list_agents without spaceId for Personal agents."
    },
    "name": {
      "type": "string",
      "description": "The new name. Leading and trailing spaces are removed. It must include letters or numbers, be at most 255 characters, and be unique, not case-sensitive, among everything in the agent's space, or for a Personal agent among everything its owner keeps outside a space."
    }
  },
  "required": [
    "agentId",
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
      "type": [
        "string",
        "null"
      ]
    },
    "spaceId": {
      "type": [
        "integer",
        "null"
      ],
      "description": "Null for a Personal agent."
    },
    "configType": {
      "type": "integer",
      "description": "1 Agent, 2 SharedFile, 3 Template, 4 Command."
    }
  },
  "required": [
    "id",
    "name",
    "spaceId",
    "configType"
  ]
}
```

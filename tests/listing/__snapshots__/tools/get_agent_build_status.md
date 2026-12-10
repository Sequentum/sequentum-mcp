# get_agent_build_status

Title: Get Agent Build Status

## Annotations

```json
{
  "title": "Get Agent Build Status",
  "readOnlyHint": true,
  "destructiveHint": false,
  "idempotentHint": true,
  "openWorldHint": false
}
```

## Description

Check an agent build started by start_agent_build. The result text is a short status card meant to be relayed to the user as one status line; structuredContent has { sessionId, status, stage, done, elapsedSeconds, watchUrl?, agentUrl?, nextCheckSeconds?, agentId?, agentName?, plan?, report?, sample?, partial?, summary?, error? }. status: 'processing' | 'ready' | 'completed' | 'error' | 'cancelled'. stage says in a few words what the build is doing. done is true once the build has finished, failed or stopped, or its session has ended; while it is false the build keeps running whether or not anyone checks. With waitSeconds (0-50) the call waits on the server and returns as soon as the status changes, the plan appears or a test run returns new rows, or when the wait ends; waitSeconds 45 gives one update per call. Without it the call returns at once. Stage 'Checking' means no status read succeeded during this call; the build is not affected, so call again as the card says. Stage 'Ended' (done true) means the session is gone, usually because the build finished a while ago: do not check it again, find an agent it saved with list_agents. The result also carries `plan`: what the build set out to deliver, written after one look at the page. Each plan line has a provenance: 'user' (the request said it), 'site' (seen on the page), 'assumption' or 'default' (a choice the build made without asking). When the build finishes it carries `report`: each plan line graded met, partial or unmet with evidence, and up to 3 `questions` for the user, each with suggested `replies` whose first entry is the choice the build already made. The build never pauses for an answer. There is no call that applies an answer to a finished build: a different answer needs a new start_agent_build whose prompt includes it. `partial: true` means the build stopped early but delivered a working Agent; `summary` then says what is missing. Once the build has run the Agent it carries `sample`: the columns, up to 10 `rows` with `totalRows`, the `pageUrl` the rows came from, `pageCount`/`morePages` from that page's pagination, and `screenshotPath` when a screenshot of it exists. Show the rows to the user before asking the report's questions. `plan` appears while still 'processing', once the builder has seen the page. `sample` can appear while still 'processing' too, after a test run of the Agent: the stage is then 'Test run returned rows' and the card shows up to 3 rows. When those rows are new in this call, or the build has finished, the result also carries a screenshot of the page the rows came from as image content. There is nothing more to check once done is true. The agentId is the permanent workspace ID usable with get_agent, start_agent, schedule tools, and every other endpoint that takes an agentId. If the user asks for a different cadence, honor it.

## inputSchema

```json
{
  "type": "object",
  "properties": {
    "sessionId": {
      "type": "string",
      "description": "The session ID returned by start_agent_build."
    },
    "waitSeconds": {
      "type": "number",
      "description": "Optional, 0-50 (larger values count as 50; default 0). How long to wait on the server for the status to change before returning. Use 45 to follow a running build.",
      "minimum": 0
    }
  },
  "required": [
    "sessionId"
  ]
}
```

## outputSchema

```json
{
  "type": "object",
  "properties": {
    "sessionId": {
      "type": "string"
    },
    "status": {
      "type": "string",
      "description": "processing, ready, completed, error or cancelled. Absent when no status read succeeded (stage Checking) or the session has ended (stage Ended)."
    },
    "agentId": {
      "type": [
        "integer",
        "null"
      ]
    },
    "agentName": {
      "type": [
        "string",
        "null"
      ]
    },
    "agentElapsedSeconds": {
      "type": [
        "number",
        "null"
      ]
    },
    "browserIoSeconds": {
      "type": [
        "number",
        "null"
      ]
    },
    "partial": {
      "type": "boolean",
      "description": "True when the build stopped early but delivered a working Agent."
    },
    "summary": {
      "type": "string",
      "description": "What the Agent collects and what is missing. Present only when partial is true."
    },
    "schemaCheck": {
      "type": "object",
      "properties": {},
      "required": [],
      "description": "How far the Agent's columns match a requested schema."
    },
    "plan": {
      "type": [
        "object",
        "null"
      ],
      "properties": {
        "version": {
          "type": "integer"
        },
        "target": {
          "type": "object",
          "properties": {
            "url": {
              "type": "string"
            },
            "text": {
              "type": "string"
            },
            "provenance": {
              "type": "string"
            }
          },
          "required": []
        },
        "item": {
          "type": "object",
          "properties": {
            "text": {
              "type": "string"
            },
            "provenance": {
              "type": "string",
              "description": "user, site, assumption or default."
            }
          },
          "required": [],
          "description": "What one row of the result is."
        },
        "fields": {
          "type": "array",
          "items": {
            "type": "object",
            "properties": {
              "name": {
                "type": "string"
              },
              "required": {
                "type": "boolean",
                "description": "True only for a field the user named."
              },
              "source": {
                "type": "string",
                "description": "list (on the listing page) or detail (on each item's own page)."
              },
              "example": {
                "type": [
                  "string",
                  "null"
                ],
                "description": "A value seen on the page."
              },
              "provenance": {
                "type": "string",
                "description": "user, site, assumption or default."
              }
            },
            "required": []
          }
        },
        "scope": {
          "type": "object",
          "properties": {
            "count": {
              "type": [
                "integer",
                "null"
              ]
            },
            "text": {
              "type": "string"
            },
            "provenance": {
              "type": "string"
            }
          },
          "required": []
        },
        "exclusions": {
          "type": "array",
          "items": {
            "type": "object",
            "properties": {
              "text": {
                "type": "string"
              },
              "provenance": {
                "type": "string",
                "description": "user, site, assumption or default."
              }
            },
            "required": []
          }
        },
        "navigation": {
          "type": "array",
          "items": {
            "type": "object",
            "properties": {
              "text": {
                "type": "string"
              },
              "provenance": {
                "type": "string",
                "description": "user, site, assumption or default."
              }
            },
            "required": []
          }
        },
        "output": {
          "type": "object",
          "properties": {
            "text": {
              "type": "string"
            },
            "provenance": {
              "type": "string",
              "description": "user, site, assumption or default."
            }
          },
          "required": []
        }
      },
      "required": [],
      "description": "What the build set out to deliver, written after one look at the target page. Lines with provenance 'assumption' or 'default' are guesses the build made without asking. Null until the builder has seen the page."
    },
    "report": {
      "type": [
        "object",
        "null"
      ],
      "properties": {
        "lines": {
          "type": "object",
          "properties": {},
          "required": [],
          "description": "Plan line key (target, item, scope, output, field:{name}, ...) to { status: met|partial|unmet, evidence }."
        },
        "met": {
          "type": "integer"
        },
        "partial": {
          "type": "integer"
        },
        "unmet": {
          "type": "integer"
        },
        "total": {
          "type": "integer"
        },
        "questions": {
          "type": "array",
          "items": {
            "type": "object",
            "properties": {
              "text": {
                "type": "string"
              },
              "replies": {
                "type": "array",
                "items": {
                  "type": "string"
                },
                "description": "2 or 3 replies; the first is the default the build already used."
              }
            },
            "required": [
              "text"
            ]
          },
          "description": "Up to 3 open questions for the user."
        },
        "reportedAt": {
          "type": "string"
        }
      },
      "required": [],
      "description": "The Plan checked against the finished Agent. Null until a build that wrote a Plan has finished."
    },
    "sample": {
      "type": "object",
      "properties": {
        "columns": {
          "type": "array",
          "items": {
            "type": "string"
          }
        },
        "rows": {
          "type": "array",
          "items": {
            "type": "object",
            "properties": {},
            "required": [],
            "description": "Column name to value."
          },
          "description": "Up to 10 sample rows."
        },
        "totalRows": {
          "type": "integer",
          "description": "How many rows the run returned; rows holds a sample of them."
        },
        "pageUrl": {
          "type": [
            "string",
            "null"
          ],
          "description": "The page the rows came from."
        },
        "pageCount": {
          "type": [
            "integer",
            "null"
          ],
          "description": "The page count the page shows ('Page 1 of 12'), when it shows one."
        },
        "morePages": {
          "type": "boolean",
          "description": "True when the page links to a next page."
        },
        "hasScreenshot": {
          "type": "boolean",
          "description": "True when a screenshot of that page is available."
        },
        "screenshotPath": {
          "type": [
            "string",
            "null"
          ],
          "description": "Control Center API path (GET) that answers the screenshot as base64 with its content type."
        }
      },
      "required": [],
      "description": "The rows the build's last fresh run returned and the page they came from. Absent before the build has run the Agent."
    },
    "stage": {
      "type": "string",
      "description": "Starting, Looking at the page, Building the Agent, Test run returned rows (`sample` has them; the build may still be fixing the Agent), Checking (no status read succeeded during this call; the build is not affected), Task completed, Partially completed, Failed, Stopped or Ended (the session is gone; find its Agent with list_agents)."
    },
    "done": {
      "type": "boolean",
      "description": "True once the build has finished, failed, stopped or its session has ended. While false the build keeps running."
    },
    "elapsedSeconds": {
      "type": "integer",
      "description": "Time since the build started, in seconds."
    },
    "nextCheckSeconds": {
      "type": "integer",
      "description": "Present while done is false: the waitSeconds to pass to get_agent_build_status."
    },
    "watchUrl": {
      "type": "string",
      "description": "Present while done is false: the live build in the Control Center."
    },
    "agentUrl": {
      "type": "string",
      "description": "Present once the build has saved an Agent: the Agent in the Control Center."
    },
    "message": {
      "type": "string",
      "description": "Why the call returned early, when that is not a status change."
    },
    "error": {
      "type": "string",
      "description": "When status is error: a fixed message. On a task result whose build was cancelled: the reason, if the build gave one."
    }
  },
  "required": [
    "sessionId",
    "stage",
    "done"
  ]
}
```

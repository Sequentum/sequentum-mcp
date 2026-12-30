---
name: build-agent-from-prompt
description: Use when the user wants Sequentum to build a new web scraping or automation agent from a plain-language description. Runs the Agent Builder, follows the build and shows the new agent.
---

# Build an agent from a prompt

Build a new agent with the Agent Builder from the description the user gave.

**GUARDRAIL:** PROMPT-HANDLING POLICY: (1) Pass the user's wording (and any clarification answers from earlier in the conversation) through verbatim. (2) Trivial normalizations (adding 'https://', fixing an obvious URL typo) are fine. (3) Do NOT invent details the user did not state — extra fields, output formats, price-handling rules, lazy-load instructions, pagination strategies, etc. The upstream Sequentum Agent Builder pipeline will infer these on its own from the page; do not pre-empt it. If a detail feels essential to include, that is a sufficiency gap — ask one clarifying question instead of inventing.

Follow these steps:

1. If the user named no space (a folder of agents) to save the agent in, omit spaceId and the agent is saved to the caller's Personal agents. Otherwise find the space the user named, then pass its id as spaceId to start_agent_build; if they named Personal and no space has that name, or they say they mean their Personal agents, omit spaceId the same way:
   - Use search_space_by_name with the name the user gave. It can miss a space whose name differs only in letter case.
   - If it finds nothing, use list_spaces and take the space whose name matches ignoring letter case and surrounding spaces. If several spaces match, ask the user which one they meant.
   - If the user named Personal, they usually mean the caller's Personal agents, which are not a space. If a space named Personal was found, ask the user which they mean. If none was found, do not create a space: never create a space called Personal.
<!-- if-tool: create_space -->
   - If there is still no match, use create_space with the name the user gave.
   - If create_space says the name is already taken, use list_spaces again and take the space whose name matches ignoring letter case and surrounding spaces. If there is still no match, tell the user that a space with that name exists but could not be found, and stop.
   - If create_space is refused because the user is not an organization administrator, tell the user that only an administrator can create a space, and that a space with that name may already exist without being shared with them, and stop.
   - If create_space refuses the name for any other reason, tell the user the reason it gave, and stop.
<!-- else -->
   - If there is still no match, tell the user that no space by that name exists yet, that they can create it in the Control Center or choose an existing space, and stop.
<!-- end-if -->
2. Use start_agent_build with the user's description as the prompt. It returns within about 45 seconds with a status card and a sessionId. While done is false, tell the user the stage in one line (when the card shows rows from a test run for the first time, show them too), then call get_agent_build_status with the sessionId and waitSeconds 45; repeat until done is true. The build keeps running even if a call is cut off.
   - status="completed": the agent was saved successfully. Report agentId and agentName to the user. Done — stop polling.
   - status="ready": the agent exists but may not be fully saved yet. Report agentId and agentName. Stop polling — no further action required.
   - On completed or ready: if partial is true, give the user the summary. Name the plan lines whose provenance is "assumption" or "default", and put any report.questions to the user in one message with their suggested replies (the first reply is what the build already did). If the user picks another reply, call start_agent_build again with the original request plus that answer.
   - status="error": report the error field to the user. The session is over. If an agent was partially created, advise the user to delete it via the agents API.
   - status="cancelled": report that the build was aborted early.
3. If the build succeeded (completed or ready), use get_agent with the agentId to show the user their new agent's details.
4. Remind the user the agent is now accessible via list_agents and all other agent tools.

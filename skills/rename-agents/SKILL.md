---
name: rename-agents
description: Use when the user wants to rename one or more Sequentum agents, such as adding a prefix or suffix to every agent in a space (a folder of agents), replacing part of their names, or naming them from a pattern filled from each agent's details, like [website]_[key data collected]. Previews the new names, warns what a rename changes and confirms, then renames each agent and reports the result.
---

# Rename agents

Rename the agents the user named, the way they described. Follow these steps:

1. Find the agents to rename.
   - If the user named a space, use search_space_by_name with the name they gave. It can miss a space whose name differs only in letter case: if it finds nothing, use list_spaces and take the space whose name matches ignoring letter case and surrounding spaces. If several spaces match, ask the user which one they meant. If none matches, tell the user and stop: renaming never creates a space. Then use get_space_agents with the space's id.
   - If the user means their Personal agents (or "Home" when no space has that name), use list_agents with spaceId 0 and configType Agent, reading every page. Personal is not a space, and list_agents without a spaceId lists agents in every space.
   - If the user gave an agent id, use get_agent with it, and check that it is an agent (configType 1).
   - If the user named agents, use search_agents for each name. It also matches descriptions. If a name matches several agents or none, or its only match is an agent whose name does not contain it, ask the user which agents they meant, in one message covering every such name, before going on. If a name matches no agent, it may be archived: say so, since an archived agent must be restored before it can be renamed.
   - If the user named neither a space nor agents, ask which agents to rename.
   - Keep only agents (configType 1). If the listing also returned shared files, templates or commands, tell the user they were left alone.
2. Work out each new name.
   - A prefix, a suffix or a replacement comes from the current name alone.
   - A pattern that needs facts about the agent uses the fields the listing already gave first: description and lastActivity, and from get_space_agents also created and updated when present. For anything else, use get_agent one agent at a time, and keep only the fields you need, since its response is large.
   - The website comes from startUrl: the site's name or its domain.
   - A date comes from created, updated or lastActivity, whichever the user meant.
   - What the agent collects comes from its description, then documentation, then the current name, in that order. That order settles it: it is not a choice to ask the user about. Use the current name only when it says what the agent collects, not a default name such as "Agent 3".
   - For every placeholder, say where its value came from. When a placeholder could come from more than one place, or from none, ask the user before computing any names: for example [yyyyMMdd] could be today, or the agent's created, updated or lastActivity date. Do not use your own idea of today's date without saying so. Never invent a value.
   - When a value cannot be worked out from those fields, mark the agent "? – couldn't tell what this agent collects" (or whichever value is missing), and ask the user to give its new name or skip it.
3. Preview, warn and confirm.
   - Say where each placeholder's value came from, then show a table of old → new names. List the agents marked "?" separately.
   - Agents whose current name is already in the new form, letter case included, are skipped, so running the same rename again does not add a prefix twice. Say which ones. A name that differs only in letter case is renamed, since a change of letter case is allowed.
   - Flag the clashes you can see, ignoring letter case: two agents in the list getting the same new name, or a new name another agent in the listing already has. The listings do not show templates, commands, shared files or archived agents, so a name one of those holds is only found when the Control Center refuses it at rename time; say so.
   - Warn: for every agent in the list, if it has no Export Name set, its export table name changes from its next run, and if it uses change tracking, change tracking starts over and reports every record as new. Default output file names, {ConfigName} in file-name patterns and destination folders, and the default email subject change too. Anyone with the agent open in the editor is told someone else changed it and must reload.
   - Ask the user to confirm before renaming anything, single ones included. Rename nothing until they agree.
4. Make one rename_agent call per agent, continuing past failures. A name the Control Center refuses comes back with its reason; count that agent as failed. If a call ends in a timeout, server error or busy reply, repeat the same call once (it is safe to repeat) and count its result.
5. Report three lists: renamed, skipped (already in the new form, clashes, agents left without a name, and any types left alone) and failed, each failed agent with its reason. Keep the old → new list of renamed agents in the reply so the user can ask to revert.

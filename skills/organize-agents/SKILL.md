---
name: organize-agents
description: Use when the user wants to put Sequentum agents into a space (a folder of agents), or to create a space for them. Finds the space or creates it, moves the named agents into it in one call, and confirms what moved.
---

# Organize agents into a space

Put the agents the user named into the space they named. Follow these steps:

1. Find the space the user named. Agents cannot be moved back to the caller's Personal agents, which are not a space: if the steps below find no space named Personal, or the user says they mean their Personal agents, tell the user so and stop.
   - Use search_space_by_name with the name the user gave. It can miss a space whose name differs only in letter case.
   - If it finds nothing, use list_spaces and take the space whose name matches ignoring letter case and surrounding spaces. If several spaces match, ask the user which one they meant.
   - If the user named Personal, they usually mean the caller's Personal agents, which are not a space. If a space named Personal was found, ask the user which they mean. If none was found, do not create a space: never create a space called Personal.
   - If there is still no match, use create_space with the name the user gave.
   - If create_space says the name is already taken, use list_spaces again and take the space whose name matches ignoring letter case and surrounding spaces. If there is still no match, tell the user that a space with that name exists but could not be found, and stop.
   - If create_space is refused because the user is not an organization administrator, tell the user that only an administrator can create a space, and that a space with that name may already exist without being shared with them, and stop.
   - If create_space refuses the name for any other reason, tell the user the reason it gave, and stop.
2. If the user named no agents, report the space's id and name, say whether it was just created, and stop. Tell the user they can build an agent into it with build-agent-from-prompt, or name agents to move into it.
3. Use search_agents for each agent name the user gave. It also matches descriptions. If a name matches several agents or none, or its only match is an agent whose name does not contain it, ask the user which agents they meant, in one message covering every such name, before moving anything.
4. Move all the agents with one move_agents_to_space call carrying every agent id. Split the ids across calls only when there are more than 50; each call then succeeds or fails on its own.
5. Report the lists in each result: the agents under moved, the agents under alreadyThere, and each agent under failed with its reason. Each call is all-or-nothing on its own: when its failed list is not empty, nothing in that call moved except the agents listed under moved. If a call ends in a timeout, server error or busy reply with no lists, repeat the same call once (it is safe to repeat) and report its lists.
6. Use get_space_agents with the space's id to confirm, and show the user the agents now in the space.

---
name: organize-agents
description: Use when the user wants to put Sequentum agents into a space (a folder of agents), or to create a space for them. Finds the space or creates it, moves the named agents into it in one call, and confirms what moved.
---

# Organize agents into a space

Put the agents the user named into the space they named. Follow these steps:

1. Find the space the user named:
   - Use search_space_by_name with the name the user gave. It can miss a space whose name differs only in letter case.
   - If it finds nothing, use list_spaces and take the space whose name matches ignoring letter case.
   - If there is still no match, use create_space with the name the user gave. If create_space says the name is already taken, use list_spaces again and take the space whose name matches ignoring letter case. If create_space is refused because the user is not an organization administrator, tell the user and stop.
2. If the user named no agents, report the space's id and name, say whether it was just created, and stop. Tell the user they can build an agent into it with build-agent-from-prompt, or name agents to move into it.
3. Use search_agents for each agent name the user gave. If a name matches several agents or none, ask the user which agents they meant, in one message covering every such name, before moving anything.
4. Move all the agents with one move_agents_to_space call carrying every agent id. Split the ids across calls only when there are more than 50.
5. Report the lists in the result: the agents under moved, the agents under alreadyThere, and each agent under failed with its reason. The move is all-or-nothing: when failed is not empty, nothing moved except the agents listed under moved. If the call ends in a timeout or server error with no lists, repeat the same call once (it is safe to repeat) and report its lists.
6. Use get_space_agents with the space's id to confirm, and show the user the agents now in the space.

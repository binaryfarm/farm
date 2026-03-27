# Binary Farm

A container management plane.

## Features

Connect hosts into a cluster to manage docker/containerd workloads across your systems.
Deploy applications, containers, stacks.
Browse running applications and examine their logs.
Manage secrets that are protected and are injected at startup for all your applications.
Know when your apps and containers are live or not.
The ability to roll back to a previous stack/app/configuration when a deploy fails.

## Dashboard

The home of your system. It shows all the hosts stats as one rollup cluster. It shows a graph of metrics from the hosts systems. It shows a list of the top running apps in the cluster (by resource consumption).

## Hosts

The hosts page where you can see your hosts, see each indivdual hosts stats, issue commands to the host or connect over ssh. Install agent to the host to join the cluster.

### List

### Add

### Remove

### Agents


## Agents (llama.cpp)

The list of running llama.cpp LLM agents in the cluster. This should allow you to choose an OpenAI-compatible agent and access it's OpenAI-compatible url. Add/Remove Models from the models page.

### List

### Add

### Remove

### Models


## Apps

The meat of the system. This is where you see a table list of your apps, rolled up into a folder-like structure where containers names are used like paths. app/web  would show as an `app` application folder with `web` under it.  You should be able to add/remove from here. Add opens a model with the form fields of a docker compose yaml, with a tab view or switch to switch it to raw docker-compose.yml paste.

The line-item for the app should show pills for tag, short-rev sha, host, and DOMAIN from tags/labels if present. (some web apps defined DOMAIN for caddy listener to wire).

The details page of a running app (or side panel view if that's the route you take) should allow us to stop/restart/kill and see the logs as well as details on the container, image, sha, etc.  If part of a stack (a compose), link to the stack url.

### List

### Details


## Images

The list of images across the cluster. Which host, which image, is it in use? This is to clean up disk space and manage the pulled images like torch. Which are huge.

### List

### Pull

### Remove


## Volumes

The list of volumes used by containers, whether they are in use or not, which host, etc.
Mostly for pruning so Add isn't really necessary here. Remove is though.

### List

### Details


## Stacks

The list of compose stacks running across the cluster. These stacks have multiple containers so we link to the app page for each container app. The details of the stack should include when it was deployed, by whom. What the state is. Healthy / Not Healthy / Not Deployed.  There should be a history so you can roll back to a previous version of the stack.  This gives us canonical history when Docker Compose doesn't.

### List

### Add

### Details

### Remove


## Secrets

The secrets management page allows you to add cluster-wide secrets, app-level secrets, and stack-level secrets to be used during the running of your apps/stacks. Secure by default.

### List

### Add

### Details

### Remove


## Network

The network page shows the different network and throughput of each host (rolled up) as well as any specific network bridges beyond the default docker br0. Add and Remove are not necessary here as stacks and networks are linked. However, seeing is managing so being able to see them is paramount.

### List


## Management

The management / admin section to manage RBAC/ACL's as well as system logs and settings.
Not a dumping ground for things that belong in other domains.


## Settings

The settings page allows you to configure the management cluster, change the agents secret key, setup the url for the management plane, things of that nature.



# Hard Requirements

No styling necessary as we use Shadcn components and composition over styling.

Bun.js [bun.com](https://www.bun.com) / if it's not backed by data, it doesn't belong on the page.

[reference](https://ui.shadcn.com/create?template=react-router&preset=b5wifnoB6)
[inspiration](https://docs.oxide.computer/guides/quickstart)
[toolbox](https://github.com/shadcn-examples/shadcn-examples/tree/main/examples)
/* الأتمتة — عُقد الدفعات الجديدة (automation/nodes/addons/)
   كل ملف عقدة مستقلة، والملف ده بيجمعهم. بيتسحب تلقائيًا من nodes/index.js
   لما 'addons' تكون في NODE_FOLDERS. */
import kubernetes from './kubernetes.js';
import docker from './docker.js';
import proxmox from './proxmox.js';
import tailscale from './tailscale.js';
import dokploy from './dokploy.js';
import azure from './azure.js';
import gcp from './gcp.js';
import caddy from './caddy.js';
import traefik from './traefik.js';
import haproxy from './haproxy.js';

export var NODES = [kubernetes, docker, proxmox, tailscale, dokploy, azure, gcp, caddy, traefik, haproxy];
export default NODES;

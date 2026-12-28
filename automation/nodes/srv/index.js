/* الأتمتة — عُقد السيرفرات والاستضافة (automation/nodes/srv/)
   كلها بـHTTP API حقيقي بتوكن. */
import backblaze from './backblaze.js';
import bunny from './bunny.js';
import cf_dns from './cf-dns.js';
import cf_pages from './cf-pages.js';
import coolify from './coolify.js';
import deno_deploy from './deno-deploy.js';
import digitalocean from './digitalocean.js';
import dockerhub from './dockerhub.js';
import fastly from './fastly.js';
import fly from './fly.js';
import heroku from './heroku.js';
import hetzner from './hetzner.js';
import hostinger from './hostinger.js';
import koyeb from './koyeb.js';
import linode from './linode.js';
import netlify from './netlify.js';
import nomad from './nomad.js';
import northflank from './northflank.js';
import porkbun from './porkbun.js';
import portainer from './portainer.js';
import pulumi from './pulumi.js';
import quay from './quay.js';
import railway from './railway.js';
import render from './render.js';
import scaleway from './scaleway.js';
import terraform_cloud from './terraform-cloud.js';
import uptime_robot from './uptime-robot.js';
import val_town from './val-town.js';
import vercel from './vercel.js';
import vultr from './vultr.js';

export var NODES = [
  backblaze, bunny, cf_dns, cf_pages, coolify, deno_deploy, digitalocean, dockerhub, fastly, fly, heroku, hetzner, hostinger, koyeb, linode, netlify, nomad, northflank, porkbun, portainer, pulumi, quay, railway, render, scaleway, terraform_cloud, uptime_robot, val_town, vercel, vultr
];
export default NODES;

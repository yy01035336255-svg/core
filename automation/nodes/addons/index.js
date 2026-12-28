/* الأتمتة — عُقد الدفعات الجديدة (automation/nodes/addons/)
   كل ملف عقدة مستقلة، والملف ده بيجمعهم. بيتسحب تلقائيًا من nodes/index.js
   لأن 'addons' في NODE_FOLDERS. */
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
import n8n from './n8n.js';
import airflow from './airflow.js';
import prefect from './prefect.js';
import dagster from './dagster.js';
import kestra from './kestra.js';
import nodeRed from './node-red.js';
import activepieces from './activepieces.js';
import budibase from './budibase.js';
import rabbitmq from './rabbitmq.js';
import kafka from './kafka.js';
import nats from './nats.js';
import temporal from './temporal.js';
import webhooksite from './webhooksite.js';
import mcp from './mcp.js';
import mailgun from './mailgun.js';
import resend from './resend.js';
import brevo from './brevo.js';
import dialog360 from './dialog360.js';
import drift from './drift.js';
import hasura from './hasura.js';
import milvus from './milvus.js';
import cockroach from './cockroach.js';
import snowflake from './snowflake.js';
import bigquery from './bigquery.js';
import astra from './astra.js';
import hubspot from './hubspot.js';
import pipedrive from './pipedrive.js';
import activecampaign from './activecampaign.js';
import klaviyo from './klaviyo.js';
import convertkit from './convertkit.js';
import ga4 from './ga4.js';
import plausible from './plausible.js';
import gsc from './gsc.js';
import prometheus from './prometheus.js';
import pagerduty from './pagerduty.js';
import opsgenie from './opsgenie.js';
import betterstack from './betterstack.js';
import wordpress from './wordpress.js';
import ghost from './ghost.js';
import webflow from './webflow.js';
import canva from './canva.js';
import unsplash from './unsplash.js';
import pexels from './pexels.js';
import miro from './miro.js';
import medium from './medium.js';
import wix from './wix.js';
import squarespace from './squarespace.js';
import airbyte from './airbyte.js';
import fivetran from './fivetran.js';
import metabase from './metabase.js';
import superset from './superset.js';
import dbt from './dbt.js';
import scrapingbee from './scrapingbee.js';
import brightdata from './brightdata.js';
import diffbot from './diffbot.js';
import kaggle from './kaggle.js';
import bubble from './bubble.js';
import backendless from './backendless.js';
import xano from './xano.js';
import appsheet from './appsheet.js';
import retool from './retool.js';
import youcom from './youcom.js';
import clipdrop from './clipdrop.js';
import playground from './playground.js';
import minimax from './minimax.js';
import jasper from './jasper.js';
import copyai from './copyai.js';
import writesonic from './writesonic.js';
import rytr from './rytr.js';
import ai21 from './ai21.js';
import opusclip from './opusclip.js';
import devin from './devin.js';
import gohighlevel from './gohighlevel.js';
import lemonsqueezy from './lemonsqueezy.js';
import paddle from './paddle.js';
import envato from './envato.js';
import moz from './moz.js';
import semrush from './semrush.js';
import uptimekuma from './uptimekuma.js';
import zabbix from './zabbix.js';
import loki from './loki.js';
import jaeger from './jaeger.js';
import onepassword from './onepassword.js';
import snyk from './snyk.js';
import awss3 from './awss3.js';
import dynamodb from './dynamodb.js';
import vertex from './vertex.js';

export var NODES = [
  kubernetes, docker, proxmox, tailscale, dokploy, azure, gcp, caddy, traefik, haproxy,
  n8n, airflow, prefect, dagster, kestra, nodeRed, activepieces, budibase,
  rabbitmq, kafka, nats, temporal, webhooksite, mcp,
  mailgun, resend, brevo, dialog360, drift,
  hasura, milvus, cockroach, snowflake, bigquery, astra,
  hubspot, pipedrive, activecampaign, klaviyo, convertkit,
  ga4, plausible, gsc, prometheus, pagerduty, opsgenie, betterstack,
  wordpress, ghost, webflow, canva, unsplash, pexels, miro, medium, wix, squarespace,
  airbyte, fivetran, metabase, superset, dbt, scrapingbee, brightdata, diffbot, kaggle,
  bubble, backendless, xano, appsheet, retool,
  youcom, clipdrop, playground, minimax, jasper, copyai, writesonic, rytr, ai21, opusclip, devin,
  gohighlevel, lemonsqueezy, paddle, envato, moz, semrush,
  uptimekuma, zabbix, loki, jaeger, onepassword, snyk,
  awss3, dynamodb, vertex
];
export default NODES;

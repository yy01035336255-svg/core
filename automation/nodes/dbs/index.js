/* الأتمتة — عُقد قواعد البيانات (automation/nodes/dbs/)
   كلها بـHTTP API حقيقي بتوكن. */
import algolia from './algolia.js';
import appwrite from './appwrite.js';
import arangodb from './arangodb.js';
import chroma from './chroma.js';
import clickhouse from './clickhouse.js';
import contentful from './contentful.js';
import convex from './convex.js';
import couchdb from './couchdb.js';
import databricks from './databricks.js';
import directus from './directus.js';
import firebase_rtdb from './firebase-rtdb.js';
import influxdb from './influxdb.js';
import meilisearch from './meilisearch.js';
import neo4j from './neo4j.js';
import neon from './neon.js';
import opensearch from './opensearch.js';
import planetscale from './planetscale.js';
import pocketbase from './pocketbase.js';
import qdrant from './qdrant.js';
import questdb from './questdb.js';
import sanity from './sanity.js';
import strapi from './strapi.js';
import supabase_mgmt from './supabase-mgmt.js';
import surrealdb from './surrealdb.js';
import turso from './turso.js';
import typesense from './typesense.js';
import upstash_redis from './upstash-redis.js';
import upstash_vector from './upstash-vector.js';
import xata from './xata.js';
import zilliz from './zilliz.js';

export var NODES = [
  algolia, appwrite, arangodb, chroma, clickhouse, contentful, convex, couchdb, databricks, directus, firebase_rtdb, influxdb, meilisearch, neo4j, neon, opensearch, planetscale, pocketbase, qdrant, questdb, sanity, strapi, supabase_mgmt, surrealdb, turso, typesense, upstash_redis, upstash_vector, xata, zilliz
];
export default NODES;

/* الأتمتة — عُقد قواعد البيانات والبيانات (automation/nodes/integrations/db/)
 كل عقدة في ملف مستقل. الملف ده بيجمعهم ويصدّرهم للمحرك والكانفاس.
 الملفات مكتفية بذاتها — بتستورد من ../../_util.js بس.
 */
import postgres from './postgres.js';
import mysql from './mysql.js';
import mssql from './mssql.js';
import sqlite from './sqlite.js';
import mongodb from './mongodb.js';
import redis from './redis.js';
import supabase from './supabase.js';
import firestore from './firestore.js';
import elasticsearch from './elasticsearch.js';
import csvJson from './csv-json.js';

export const NODES = [
 postgres, mysql, mssql, sqlite, mongodb,
 redis, supabase, firestore, elasticsearch, csvJson
];

export default NODES;

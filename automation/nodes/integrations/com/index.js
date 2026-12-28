/* الأتمتة — عُقد التجارة والدفع (automation/nodes/integrations/com/)
 كل عقدة في ملف مستقل. الملف ده بيجمعهم ويصدّرهم للمحرك والكانفاس.
 الملفات مكتفية بذاتها — بتستورد من ../../_util.js بس.
 */
import stripe from './stripe.js';
import paypal from './paypal.js';
import shopify from './shopify.js';
import woocommerce from './woocommerce.js';
import gumroad from './gumroad.js';
import paymob from './paymob.js';
import fawry from './fawry.js';
import amazonSeller from './amazon-seller.js';
import etsy from './etsy.js';
import salla from './salla.js';
import zid from './zid.js';
import bigcommerce from './bigcommerce.js';
import square from './square.js';
import wise from './wise.js';
import payoneer from './payoneer.js';

export const NODES = [
 stripe, paypal, shopify, woocommerce, gumroad,
 paymob, fawry, amazonSeller, etsy,
 salla, zid, bigcommerce, square, wise, payoneer
];

export default NODES;

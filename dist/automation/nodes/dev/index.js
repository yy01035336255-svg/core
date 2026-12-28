/* الأتمتة — عُقد أدوات البرمجة (automation/nodes/dev/)
   كلها بـHTTP API حقيقي بتوكن. */
import amplitude from './amplitude.js';
import artifactory from './artifactory.js';
import bugsnag from './bugsnag.js';
import buildkite from './buildkite.js';
import circleci from './circleci.js';
import codecov from './codecov.js';
import codefresh from './codefresh.js';
import datadog from './datadog.js';
import doppler from './doppler.js';
import drone from './drone.js';
import flagsmith from './flagsmith.js';
import gitguardian from './gitguardian.js';
import grafana from './grafana.js';
import honeycomb from './honeycomb.js';
import jenkins from './jenkins.js';
import launchdarkly from './launchdarkly.js';
import mixpanel from './mixpanel.js';
import newrelic from './newrelic.js';
import npm from './npm.js';
import posthog from './posthog.js';
import postman from './postman.js';
import rollbar from './rollbar.js';
import semgrep from './semgrep.js';
import sentry from './sentry.js';
import snyk from './snyk.js';
import sonarqube from './sonarqube.js';
import statsig from './statsig.js';
import teamcity from './teamcity.js';
import unleash from './unleash.js';
import vault from './vault.js';

export var NODES = [
  amplitude, artifactory, bugsnag, buildkite, circleci, codecov, codefresh, datadog, doppler, drone, flagsmith, gitguardian, grafana, honeycomb, jenkins, launchdarkly, mixpanel, newrelic, npm, posthog, postman, rollbar, semgrep, sentry, snyk, sonarqube, statsig, teamcity, unleash, vault
];
export default NODES;

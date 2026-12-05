import Resolver from '@forge/resolver';
import { runAiJob } from './triage';

// Queue consumer for AI triage jobs (see queueAi in triage.js).
const resolver = new Resolver();
resolver.define('run', async ({ payload }) => runAiJob(payload));

export const handler = resolver.getDefinitions();

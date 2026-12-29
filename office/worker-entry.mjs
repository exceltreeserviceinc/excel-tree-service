import {WorkerEntrypoint} from 'cloudflare:workers';
import office from './index.mjs';
import {saveWebsiteEstimate} from './estimate-intake.mjs';
export default office;
// Separate write-only RPC capability. Existing Office HTTP routes still require authentication.
export class EstimateIntake extends WorkerEntrypoint {
 async submit(input){
  if(this.env.OFFICE_ENABLED!=='yes'||this.env.ESTIMATE_INTAKE_ENABLED!=='yes'||!this.env.OFFICE_DB)throw Error('Intake unavailable');
  return await saveWebsiteEstimate(this.env.OFFICE_DB,input);
 }
}

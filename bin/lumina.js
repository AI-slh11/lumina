#!/usr/bin/env node
import {initSite,auditSite,buildSite} from '../lib/index.js';
const [command,target,...flags]=process.argv.slice(2);
const help=`Lumina — static sites without a framework tax
  lumina init <directory> [--title "My site"]
  lumina check <directory> [--json] [--max-bytes N]
  lumina build <directory> [--max-bytes N]
  lumina help
Checks are local static heuristics, not WCAG certification.`;
function parse(){
  const opts={};
  while(flags.length){
    const f=flags.shift();
    if(f==='--json'&&command==='check'){opts.json=true;continue;}
    if(f==='--title'&&command==='init'&&flags.length){opts.title=flags.shift();continue;}
    if(f==='--max-bytes'&&command!=='init'&&flags.length){opts.maxBytes=Number(flags.shift());if(!Number.isSafeInteger(opts.maxBytes)||opts.maxBytes<1)throw new Error('Invalid byte budget.');continue;}
    throw new Error('Unknown or incomplete flag: '+f);
  }return opts;
}
function printReport(report,json){
  if(json)console.log(JSON.stringify(report,null,2));
  else {
    for(const i of report.issues)console.log(i.severity.toUpperCase()+' '+i.file+' ['+i.rule+'] '+i.message);
    console.log(report.files+' files — '+report.errors+' errors, '+report.warnings+' warnings');
  }
}
try {
  if(!command||['help','-h','--help'].includes(command))console.log(help);
  else {
    if(!target||target.startsWith('--'))throw new Error('Choose a target directory.');
    const opts=parse();
    if(command==='init')console.log('Created '+await initSite(target,opts));
    else if(command==='check'){const r=await auditSite(target,opts);printReport(r,opts.json);if(r.errors)process.exitCode=1;}
    else if(command==='build'){const r=await buildSite(target,opts);printReport(r.report);if(r.output)console.log('Ready to deploy: '+r.output);else process.exitCode=1;}
    else throw new Error('Unknown command: '+command);
  }
}catch(err){console.error('Lumina: '+err.message);process.exitCode=1;}

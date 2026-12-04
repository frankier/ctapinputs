function runctap_branches(varargin)
  p=inputParser(); addParameter(p,'proj_root',''); addParameter(p,'runps',[1 2 3]);
  parse(p,varargin{:}); root=p.Results.proj_root;
  Cfg.env.paths.ctapRoot=fullfile(root,'prc');
  Cfg.eeg.reference={'asis'};
  Cfg.pipe.runSets={1,1,1};
  pipes={@root_a,@root_b,@child};
  Cfg.pipe_src=[cellfun(@func2str,pipes,'UniformOutput',false)', {NaN;NaN;[1 2]}];
  Cfg=get_meas_cfg_MC(Cfg,fullfile(root,'mc.xlsx'));
  Cfg.MC=cfg_validate_MC_paths(Cfg.MC,fullfile(root,'raw'));
  CTAP_pipeline_brancher(Cfg,pipes,'runPipes',p.Results.runps);
end

function [c,args]=root_a(c)
  c.id='a'; c.srcid={''}; c.pipe.stepSets=struct('id','1_prepare','funH',{{@CTAP_scale}});
  c.pipe.runSets={'1_prepare'}; args.scale.factor=2;
end
function [c,args]=root_b(c)
  [c,args]=root_a(c); c.id='b'; args.scale.factor=3;
end
function [c,args]=child(c)
  c.id='child'; c.srcid={'a#1_prepare','b#1_prepare'};
  c.pipe.stepSets=struct('id','1_child','save',false,'funH',{{@CTAP_scale,@CTAP_scale}});
  c.pipe.runSets={'1_child'}; args.scale=struct('factor',{2,3});
end

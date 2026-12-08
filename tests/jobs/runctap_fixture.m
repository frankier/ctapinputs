function runctap_fixture(varargin)
  p = inputParser();
  addParameter(p,'proj_root',''); addParameter(p,'step_sets','all'); addParameter(p,'annotate',true); parse(p,varargin{:});
  Cfg.id='demo';
  Cfg.env.paths.ctapRoot=fullfile(p.Results.proj_root,'out');
  Cfg.env.paths.dataRoot=p.Results.proj_root;
  Cfg.eeg.reference={'asis'};
  Cfg.custom.callback=@any;
  Cfg.custom.nested={[], {uint64(2)^uint64(60), [NaN; Inf; -Inf]}};
  Cfg.custom.matrix=[1 2; 3 4];
  Cfg.pipe.stepSets(1)=struct('id','prepare','funH',{{@CTAP_scale}});
  Cfg.pipe.stepSets(2)=struct('id','finish','funH',{{@CTAP_scale}});
  Cfg.pipe.runSets=p.Results.step_sets;
  Cfg=get_meas_cfg_MC(Cfg,p.Results.proj_root,'eeg_ext','*.set');
  if p.Results.annotate
    for i=1:numel(Cfg.MC.measurement), Cfg.MC.measurement(i).input.samples=[i i+1]; end
  end
  args.scale=struct('factor',{2,3});
  Cfg=ctap_auto_config(Cfg,args);
  CTAP_pipeline_looper(Cfg,'overwrite',true);
end

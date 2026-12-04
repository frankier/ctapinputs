function CTAP_pipeline_brancher(Cfg,pipes,varargin)
  opts = struct(varargin{:});
  selected = 1:numel(pipes);
  if isfield(opts,'runPipes'), selected = sort(opts.runPipes); endif
  Cfg.pipe.totalSets = 0;
  for i = 1:numel(pipes)
    if i >= min(selected) && !ismember(i,selected), continue; endif
    [base,args] = pipes{i}(Cfg);
    if i < min(selected)
      Cfg.pipe.totalSets += numel(base.pipe.runSets);
      continue;
    endif
    base.pipe.runSets = {base.pipe.stepSets(Cfg.pipe.runSets{i}).id};
    Cfg.HYDRA.funH.(sprintf('a%d',i)) = base.pipe.stepSets.funH;
    Cfg.HYDRA.ctapArgs.(sprintf('a%d',i)) = args;
    Cfg.HYDRA.currentp = i;
    base.HYDRA = Cfg.HYDRA;
    Cfg.pipe.totalSets += numel(base.pipe.runSets);
    for k = base.pipe_src{i,2}
      if !isnan(k) && (isempty(base.srcid{k}) || any(isnan(base.srcid{k}))), continue; endif
      instance = base;
      instance.env.paths = cfg_create_branch_paths(Cfg.env.paths.ctapRoot,base.id,base.srcid,k);
      instance = ctap_auto_config(instance,args);
      instance.MC = Cfg.MC;
      CTAP_pipeline_looper(instance,varargin{:});
    endfor
  endfor
endfunction

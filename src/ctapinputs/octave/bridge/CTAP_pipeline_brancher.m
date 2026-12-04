function CTAP_pipeline_brancher(Cfg,pipes,varargin)
  opts = struct(varargin{:});
  selected = 1:numel(pipes);
  if isfield(opts,'runPipes'), selected = sort(opts.runPipes); endif
  if isempty(selected) || any(!ismember(selected,1:numel(pipes)))
    error('Invalid runPipes selection');
  endif
  runner = {};
  for key = {'debug','overwrite'}
    if isfield(opts,key{1}), runner(end+1:end+2)={key{1},opts.(key{1})}; endif
  endfor
  Cfg.pipe.totalSets = 0;
  for i = 1:numel(pipes)
    if i >= min(selected) && !ismember(i,selected), continue; endif
    [base,args] = pipes{i}(Cfg);
    if i < min(selected)
      if isequal(base.pipe.runSets,{'all'})
        Cfg.pipe.totalSets += numel(base.pipe.stepSets);
      else
        Cfg.pipe.totalSets += sum(!cellfun(@isempty,base.pipe.runSets));
      endif
      continue;
    endif
    base.pipe.runSets = {base.pipe.stepSets(Cfg.pipe.runSets{i}).id};
    Cfg.HYDRA.funH.(sprintf('a%d',i)) = base.pipe.stepSets.funH;
    Cfg.HYDRA.ctapArgs.(sprintf('a%d',i)) = args;
    Cfg.HYDRA.currentp = i;
    base.HYDRA = Cfg.HYDRA;
    if !iscell(base.srcid), base.srcid = {base.srcid}; endif
    Cfg.pipe.totalSets += numel(base.pipe.runSets);
    for k = base.pipe_src{i,2}
      if !isnan(k) && (isempty(base.srcid{k}) || any(isnan(base.srcid{k}))), continue; endif
      instance = base;
      instance.env.paths = cfg_create_branch_paths(Cfg.env.paths.ctapRoot,base.id,base.srcid,k);
      instance = ctap_auto_config(instance,args);
      instance.MC = Cfg.MC;
      CTAP_pipeline_looper(instance,runner{:});
    endfor
  endfor
endfunction

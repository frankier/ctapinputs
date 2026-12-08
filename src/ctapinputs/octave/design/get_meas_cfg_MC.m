function Cfg = get_meas_cfg_MC(Cfg, source, varargin)
  global ctapi_recipe;
  if !isempty(fieldnames(ctapi_recipe))
    error('Design export requires a single measurement acquisition recipe');
  endif
  ctapi_recipe = struct('source',source,'arguments',{varargin});
  if isfield(Cfg,'env') && isfield(Cfg.env,'paths') && isfield(Cfg.env.paths,'projectRoot')
    ctapi_recipe.projectRoot = Cfg.env.paths.projectRoot;
  endif
  Cfg.MC = ctapi_deferred();
  Cfg.pipe.runMeasurements = ctapi_deferred();
endfunction

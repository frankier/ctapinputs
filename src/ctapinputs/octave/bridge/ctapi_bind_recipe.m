function data = ctapi_bind_recipe(recipe_json)
  recipe = jsondecode(recipe_json);
  args = ctapi_arg(recipe.arguments);
  cfg = get_meas_cfg_MC(struct(),recipe.source,args{:});
  if isfield(recipe,'validatePaths')
    cfg.MC = cfg_validate_MC_paths(cfg.MC,recipe.validatePaths);
  endif
  data = jsonencode(ctapi_encode(struct('mc',cfg.MC,'cases',{cfg.pipe.runMeasurements})));
endfunction

function CTAP_pipeline_looper(Cfg,varargin)
  global ctapi_runs ctapi_raw ctapi_recipe;
  opts = struct(varargin{:});
  ctapi_runs{end+1} = ctapi_encode(struct('cfg',Cfg,'raw',ctapi_raw,'options',opts,'recipe',ctapi_recipe));
endfunction

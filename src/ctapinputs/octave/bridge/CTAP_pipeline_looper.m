function CTAP_pipeline_looper(Cfg,varargin)
  global ctapi_runs ctapi_raw ctapi_recipe;
  parser = inputParser();
  addParameter(parser,'overwrite',false,@islogical);
  addParameter(parser,'debug',false,@islogical);
  addParameter(parser,'parafor',false,@islogical);
  addParameter(parser,'trackfail',false,@islogical);
  parse(parser,varargin{:});
  opts = parser.Results;
  ctapi_runs{end+1} = ctapi_encode(struct('cfg',Cfg,'raw',ctapi_raw,'options',opts,'recipe',ctapi_recipe));
endfunction

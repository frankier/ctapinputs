function Cfg = ctap_auto_config(Cfg,args)
  global ctapi_raw;
  ctapi_raw = struct('cfg',Cfg,'args',args);
  Cfg = ctapi_normalize(Cfg,args);
endfunction

const fs=require("fs"),path=require("path");
const OWNER_EMAIL=(process.env.OWNER_EMAIL||"uzair.mukabir@gmail.com").toLowerCase();
const file=path.join(__dirname,"data","users.json");
if(!fs.existsSync(file)){console.error("No account database found. Start the server and create your account first.");process.exit(1)}
const db=JSON.parse(fs.readFileSync(file,"utf8"));
const user=db.users.find(u=>u.email===OWNER_EMAIL);
if(!user){console.error("Owner account not found. Create an account using the configured owner email first.");process.exit(1)}
const other=db.users.find(u=>u.role==="owner"&&u.id!==user.id);
if(other){console.error("Another owner account already exists. Refusing to replace it.");process.exit(1)}
user.role="owner";
const temp=file+".tmp";
fs.writeFileSync(temp,JSON.stringify(db,null,2),{mode:0o600});
fs.renameSync(temp,file);
console.log("Owner role enabled for "+OWNER_EMAIL+". Sign out and sign in again.");
